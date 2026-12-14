// The 3D palm-leaf book. 50 leaves stand in a row between two wooden boards.
// Searched leaves rise. The open leaf comes out and turns to face the reader.

import * as THREE from "./three/three.module.js";

const LENGTH = 3; // one leaf, in scene units
const HEIGHT = 1;
const HOLE = 1.31; // distance of each cord hole from the middle of a leaf
const QUARTER_TURN = Math.PI / 2;

const COLORS = {
  leaf: 0xffe2a0,
  edge: 0xd98e00,
  searched: 0x2f2868,
  cited: 0xb01c30,
  wood: 0x7c3d17,
};

const calm = matchMedia("(prefers-reduced-motion: reduce)");

/* ---------- Shapes ---------- */

// A leaf is a rounded rectangle with two holes. Its thickness is 1 and is scaled later.
function leafGeometry(length, height) {
  const x = length / 2;
  const y = height / 2;
  const r = 0.09;
  const shape = new THREE.Shape();
  shape.moveTo(-x + r, -y);
  shape.lineTo(x - r, -y).quadraticCurveTo(x, -y, x, -y + r);
  shape.lineTo(x, y - r).quadraticCurveTo(x, y, x - r, y);
  shape.lineTo(-x + r, y).quadraticCurveTo(-x, y, -x, y - r);
  shape.lineTo(-x, -y + r).quadraticCurveTo(-x, -y, -x + r, -y);
  for (const side of [-HOLE, HOLE]) {
    shape.holes.push(new THREE.Path().absarc(side, 0, 0.045, 0, Math.PI * 2, true));
  }
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, curveSegments: 10 });
  geometry.translate(0, 0, -0.5);

  // Stretch the texture over the whole leaf
  const { position, uv } = geometry.attributes;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, position.getX(i) / length + 0.5, position.getY(i) / height + 0.5);
  }
  return geometry;
}

/* ---------- The writing on a leaf ---------- */

function wrapText(pen, text, width, maxLines) {
  const lines = [];
  let line = "";
  for (const word of text.split(" ")) {
    const longer = line ? `${line} ${word}` : word;
    if (pen.measureText(longer).width <= width) {
      line = longer;
    } else {
      lines.push(line);
      line = word;
    }
  }
  lines.push(line);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] += " …";
  }
  return lines;
}

function drawPage(blocks, cited) {
  const canvas = document.createElement("canvas");
  canvas.width = 1536;
  canvas.height = 512;
  const pen = canvas.getContext("2d");
  const accent = cited ? "#b01c30" : "#1f1a40";
  pen.fillStyle = "#fde7a9";
  pen.fillRect(0, 0, 1536, 512);

  // Margins and ringed holes, as on real palm-leaf manuscripts
  pen.fillStyle = accent;
  for (const x of [184, 196, 1332, 1344]) pen.fillRect(x, 0, 5, 512);
  pen.strokeStyle = accent;
  pen.lineWidth = 7;
  for (const side of [-HOLE, HOLE]) {
    pen.beginPath();
    pen.arc(768 + side * 512, 256, 42, 0, Math.PI * 2);
    pen.stroke();
  }

  // The heading of the page, then as much of the text as fits
  const heading = blocks.find((b) => b.type === "heading" && !b.text.startsWith("CHAPTER")) || blocks.find((b) => b.type === "item") || blocks[0];
  const body = blocks.slice(blocks.indexOf(heading) + 1).map((b) => b.text).join(" ");
  const width = 1040;
  pen.textBaseline = "top";
  pen.fillStyle = accent;
  pen.font = '750 58px "Anek Latin", sans-serif';
  let y = 52;
  for (const line of wrapText(pen, heading.text, width, 2)) {
    pen.fillText(line, 240, y);
    y += 64;
  }
  y += 18;
  pen.fillStyle = "#1f1a40";
  pen.font = '500 48px "Anek Latin", sans-serif';
  for (const line of wrapText(pen, body, width, Math.floor((480 - y) / 62))) {
    pen.fillText(line, 240, y);
    y += 62;
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/* ---------- The scene ---------- */

export function createScene(stage, buttons, onLost) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.shadowMap.enabled = true;
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-hidden", "true");
  stage.prepend(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 60);

  scene.add(new THREE.HemisphereLight(0xffffff, 0xffe0a0, 2.5));
  const sun = new THREE.DirectionalLight(0xffffff, 1.95);
  sun.position.set(-0.6, 7, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 5;
  sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 6, bottom: -6, near: 1, far: 22 });
  scene.add(sun);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 30), new THREE.ShadowMaterial({ color: 0x9a3a00, opacity: 0.38 }));
  ground.rotation.x = -QUARTER_TURN;
  ground.receiveShadow = true;
  scene.add(ground);

  const geometry = leafGeometry(LENGTH, HEIGHT);
  const leaves = buttons.map(() => {
    const face = new THREE.MeshStandardMaterial({ color: COLORS.leaf, roughness: 0.85 });
    const edge = new THREE.MeshStandardMaterial({ color: COLORS.edge, roughness: 0.7 });
    const mesh = new THREE.Mesh(geometry, [face, edge]);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    return { mesh, face, edge, now: null, goal: null, delay: 0, color: null, texture: null };
  });

  const wood = new THREE.MeshStandardMaterial({ color: COLORS.wood, roughness: 0.6 });
  const boardGeometry = leafGeometry(LENGTH + 0.25, HEIGHT + 0.16);
  const boards = [-1, 1].map((side) => {
    const mesh = new THREE.Mesh(boardGeometry, wood);
    mesh.rotation.y = QUARTER_TURN;
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    return { mesh, side };
  });

  // Two cords run through the holes of every leaf
  const cordMaterial = new THREE.MeshStandardMaterial({ color: COLORS.cited, roughness: 0.8 });
  const cords = [-HOLE, HOLE].map((z) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1, 8), cordMaterial);
    mesh.rotation.z = QUARTER_TURN;
    mesh.position.set(0, HEIGHT / 2, z - LENGTH / 2);
    scene.add(mesh);
    return mesh;
  });

  const paint = new THREE.Color();
  let searched = [];
  let cited = [];
  let openPage = null;
  let waiting = false;
  let pointer = null; // position over the row, in leaves
  let tilt = { x: 0, y: 0 };
  let columns = []; // x of each leaf
  let spacing = 0.2;
  let opened = calm.matches ? 1 : 0; // 0 = closed book, 1 = spread across the page
  let openScale = 1.6;
  let openLimit = 0; // how far from the middle the open leaf may go
  let frame = 0;
  let last = 0;

  // Line every leaf up with its button, so clicks and page numbers match
  function resize() {
    const box = stage.getBoundingClientRect();
    if (!box.width) return;
    const unit = box.width < 640 ? 66 : 88; // pixels per scene unit at the front of the row
    const view = box.height / unit;
    const distance = view / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    const angle = 0.36;
    const middle = view / 2 - 0.12;
    camera.position.set(0, middle + distance * Math.sin(angle), distance * Math.cos(angle));
    camera.lookAt(0, middle, 0);
    camera.aspect = box.width / box.height;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(box.width, box.height);

    const perUnit = (new THREE.Vector3(1, 0, 0).project(camera).x * box.width) / 2;
    columns = buttons.map((button) => {
      const column = button.getBoundingClientRect();
      return (column.left + column.width / 2 - box.left - box.width / 2) / perUnit;
    });
    spacing = columns[1] - columns[0];
    openScale = Math.min(1.6, (spacing * buttons.length * 0.8) / LENGTH);

    // The open leaf is nearer to the camera, so it looks larger: keep all of it inside the row
    const openEdge = new THREE.Vector3(1, 1.18 + HEIGHT * openScale, 0.3).project(camera).x * (box.width / 2);
    openLimit = ((columns[columns.length - 1] + spacing) * perUnit) / openEdge - (openScale * LENGTH) / 2;
    setGoals();
  }

  // Where should every leaf be now?
  function setGoals() {
    if (!columns.length) return;
    let order = 0;
    const thickness = Math.min(0.075, spacing * 0.42);
    leaves.forEach((leaf, index) => {
      const page = index + 1;
      const isSearched = searched.includes(page);
      const isCited = cited.includes(page);
      const x = columns[index] * (0.12 + 0.88 * opened);
      const turn = x < 0 ? QUARTER_TURN : -QUARTER_TURN; // the written side faces the middle

      if (page === openPage) {
        leaf.goal = {
          x: THREE.MathUtils.clamp(x, -openLimit, openLimit),
          y: 1.18 + (HEIGHT * openScale) / 2,
          z: 0.1,
          turn: tilt.x * 0.16 - Math.sign(x || 1) * 0.1,
          lean: tilt.y * 0.1 - 0.1,
          size: openScale,
          thickness: 0.06,
        };
      } else {
        const near = pointer === null ? 0 : Math.exp(-((index - pointer) ** 2) / 5);
        const lift = isCited ? 0.75 : isSearched ? 0.5 : near * 0.28;
        leaf.goal = { x, y: HEIGHT / 2 + lift, z: -LENGTH / 2, turn, lean: 0, size: 1, thickness };
      }
      leaf.color = isCited ? COLORS.cited : isSearched ? COLORS.searched : null; // null = plain leaf
      leaf.delay = isSearched && waiting ? order++ * 0.05 : 0;
      if (!leaf.now || calm.matches) leaf.now = { ...leaf.goal };
    });
    start();
  }

  function moveBoardsAndCords() {
    const end = (columns[columns.length - 1] + spacing * 0.5 + 0.06) * (0.12 + 0.88 * opened) + 0.06 * (1 - opened);
    for (const { mesh, side } of boards) {
      mesh.position.set(side * end, (HEIGHT + 0.16) / 2, -LENGTH / 2);
      mesh.scale.z = 0.1;
    }
    for (const cord of cords) cord.scale.y = end * 2 + 0.3;
  }

  function draw(time) {
    const step = Math.min((time - last) / 1000, 0.05);
    last = time;
    let moving = false;

    if (opened < 1) {
      opened = Math.min(1, opened + step / 0.9);
      const eased = 1 - (1 - opened) ** 4;
      leaves.forEach((leaf, index) => {
        if (index + 1 !== openPage) leaf.now.x = leaf.goal.x = columns[index] * (0.12 + 0.88 * eased);
      });
      const real = opened;
      opened = eased;
      moveBoardsAndCords();
      opened = real;
      moving = true;
    } else {
      moveBoardsAndCords();
    }

    const pull = calm.matches ? 1 : 1 - Math.exp(-step * 9);
    leaves.forEach((leaf, index) => {
      const { mesh, now, goal } = leaf;
      if (leaf.delay > 0) {
        leaf.delay -= step;
        moving = true;
        return;
      }
      for (const key in goal) {
        const gap = goal[key] - now[key];
        if (Math.abs(gap) > 0.0008) {
          now[key] += gap * pull;
          moving = true;
        } else {
          now[key] = goal[key];
        }
      }
      // While Gemini is reading, the searched leaves move gently
      const isWaiting = waiting && !calm.matches && searched.includes(index + 1);
      const sway = isWaiting ? Math.sin(time / 320 + index) * 0.07 : 0;
      if (isWaiting) moving = true;

      mesh.position.set(now.x, now.y + sway, now.z);
      mesh.rotation.set(now.lean, now.turn, 0);
      mesh.scale.set(now.size, now.size, now.thickness);
      leaf.edge.color.lerp(paint.set(leaf.color ?? COLORS.edge), pull);
      if (!leaf.texture) leaf.face.color.lerp(paint.set(leaf.color ?? COLORS.leaf), pull);

      // Wipe the writing once the leaf is back in the row
      if (leaf.texture && index + 1 !== openPage && Math.abs(now.turn - goal.turn) < 0.05) {
        setWriting(leaf, null);
      }
    });

    renderer.render(scene, camera);
    frame = moving ? requestAnimationFrame(draw) : 0;
  }

  // Draw only while something moves, so an idle page uses no power
  function start() {
    if (frame) return;
    last = performance.now();
    frame = requestAnimationFrame(draw);
  }

  function setWriting(leaf, texture) {
    leaf.texture?.dispose();
    leaf.texture = texture;
    leaf.face.map = texture;
    leaf.face.color.set(texture ? 0xeae6e0 : leaf.color ?? COLORS.leaf);
    leaf.face.needsUpdate = true;
  }

  stage.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse" || !columns.length) return;
    const first = buttons[0].getBoundingClientRect();
    const box = stage.getBoundingClientRect();
    const overRow = event.clientY > box.bottom - 190;
    pointer = overRow ? (event.clientX - first.left) / first.width - 0.5 : null;
    tilt = {
      x: ((event.clientX - box.left) / box.width) * 2 - 1,
      y: ((event.clientY - box.top) / box.height) * 2 - 1,
    };
    setGoals();
  });
  stage.addEventListener("pointerleave", () => {
    pointer = null;
    tilt = { x: 0, y: 0 };
    setGoals();
  });
  canvas.addEventListener("webglcontextlost", () => {
    cancelAnimationFrame(frame);
    canvas.remove();
    onLost();
  });
  new ResizeObserver(resize).observe(stage);
  resize();

  return {
    mark(newSearched, newCited) {
      searched = newSearched;
      cited = newCited;
      waiting = searched.length > 0 && cited.length === 0;
      setGoals();
    },
    rest() {
      waiting = false;
    },
    open(page, blocks) {
      openPage = page;
      if (page) setWriting(leaves[page - 1], drawPage(blocks, cited.includes(page)));
      setGoals();
    },
  };
}
