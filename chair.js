import * as THREE from "three";

export const dimensions = {
  height: 0.970,
  armSpacing: 0.555,
  deployedDepth: 0.860,
  seatHeight: 0.440,
  tabletHeight: 0.650,
};

const samples = 80;
const ease = (value) => THREE.MathUtils.smoothstep(value, 0, 1);
const phase = (progress, start, end) => ease((progress - start) / (end - start));
const tabletPin = new THREE.Vector3(.009, .014, .017);

function finish(rgb, roughness, metalness = 0) {
  return new THREE.MeshStandardMaterial({ color: rgb, roughness, metalness });
}

function woodGrain() {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d");
  const image = ctx.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const bend = x + 7 * Math.sin(y / 53 + x / 33) + 2.5 * Math.sin(y / 21);
      const grain = 4 * Math.sin(bend / 5.2) + 2.5 * Math.sin(bend * 1.18)
        + 2 * Math.cos(x * 13.79 + y * 0.23) + 5 * Math.sin(bend / 26);
      const i = 4 * (x + y * 256);
      image.data.set([222 + grain, 180 + grain, 121 + grain, 255], i);
    }
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function outline(start, curves, count = samples) {
  const shape = new THREE.Shape();
  shape.moveTo(...start);
  for (const curve of curves) shape.bezierCurveTo(...curve);
  shape.closePath();
  return shape.getSpacedPoints(count).slice(0, -1);
}

function loft(rings, axes, uv) {
  const width = rings[0].length;
  const vertices = rings.flat();
  const indexes = [];
  for (let row = 0; row < rings.length - 1; row++) {
    for (let column = 0; column < width; column++) {
      const a = row * width + column;
      const b = row * width + (column + 1) % width;
      indexes.push(a, b, b + width, a, b + width, a + width);
    }
  }
  // Match cap edge winding to the first and last side rings.
  for (const row of [0, rings.length - 1]) {
    const ring = rings[row];
    const projected = ring.map((point) => new THREE.Vector2(point[axes[0]], point[axes[1]]));
    const triangles = THREE.ShapeUtils.triangulateShape(projected, []);
    const next = triangles.some((triangle) =>
      triangle.some((index, i) => index === 0 && triangle[(i + 1) % 3] === 1),
    );
    for (const triangle of triangles) {
      if (next === (row === 0)) triangle.reverse();
      indexes.push(...triangle.map((index) => row * width + index));
    }
  }
  let volume6 = 0;
  for (let i = 0; i < indexes.length; i += 3) {
    const [a, b, c] = indexes.slice(i, i + 3).map((index) => vertices[index]);
    volume6 += a[0] * (b[1] * c[2] - b[2] * c[1])
      + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  }
  if (volume6 < 0) {
    for (let i = 0; i < indexes.length; i += 3) {
      [indexes[i + 1], indexes[i + 2]] = [indexes[i + 2], indexes[i + 1]];
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices.flat(), 3));
  if (uv) geometry.setAttribute("uv", new THREE.Float32BufferAttribute(vertices.flatMap(uv), 2));
  geometry.setIndex(indexes);
  geometry.computeVertexNormals();
  return geometry;
}

function mesh(parent, name, geometry, material, position = [0, 0, 0]) {
  const object = new THREE.Mesh(geometry, material);
  object.name = name;
  object.position.set(...position);
  object.castShadow = object.receiveShadow = true;
  parent.add(object);
  return object;
}

function joint(parent, name, x, y, z) {
  const group = new THREE.Group();
  group.name = name;
  group.position.set(x, y, z);
  parent.add(group);
  return group;
}

function tube(parent, name, points, radius, material) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  mesh(parent, name, new THREE.TubeGeometry(curve, points.length * 2, radius, 6), material);
}

function rod(parent, name, a, b, radius, material) {
  const from = new THREE.Vector3(...a);
  const to = new THREE.Vector3(...b);
  const delta = to.clone().sub(from);
  const part = mesh(parent, name, new THREE.CylinderGeometry(radius, radius, delta.length(), 20),
    material, from.lerp(to, 0.5).toArray());
  part.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
}

function board(parent, name, plan, faces, material, position, transform = (u, y, v) => [u, y, v]) {
  const center = plan.reduce((sum, p) => sum.add(p), new THREE.Vector2()).divideScalar(plan.length);
  const width = Math.max(...plan.map((p) => Math.abs(p.x - center.x))) * 2;
  const depth = Math.max(...plan.map((p) => Math.abs(p.y - center.y))) * 2;
  const rings = faces.map(([height, scale]) => plan.map((p) => {
    const { x, y } = center.clone().lerp(p, scale);
    return transform(x, height, y);
  }));
  const geometry = loft(rings, [0, 2], ([x, , z]) => [
    .5 + (x - center.x) / width, .5 + (z - center.y) / depth,
  ]);
  return mesh(parent, name, geometry, material, position);
}

function roundedPlan(width, rear, front, radius) {
  const left = -width / 2;
  const right = width / 2;
  const r = radius;
  const k = r * 0.5522848;
  const shape = new THREE.Shape();
  shape.moveTo(left + r, rear);
  shape.lineTo(right - r, rear);
  shape.bezierCurveTo(right - r + k, rear, right, rear + r - k, right, rear + r);
  shape.lineTo(right, front - r);
  shape.bezierCurveTo(right, front - r + k, right - r + k, front, right - r, front);
  shape.lineTo(left + r, front);
  shape.bezierCurveTo(left + r - k, front, left, front - r + k, left, front - r);
  shape.lineTo(left, rear + r);
  shape.bezierCurveTo(left, rear + r - k, left + r - k, rear, left + r, rear);
  shape.closePath();
  return shape.getSpacedPoints(72).slice(0, -1);
}

const backStations = [
  // Height, half width, rear and front at the midline (meters).
  [.285, .192, -.248, -.179], [.302, .222, -.265, -.147],
  [.351, .237, -.269, -.141], [.450, .239, -.274, -.129],
  [.558, .236, -.284, -.124], [.653, .231, -.300, -.136],
  [.740, .230, -.320, -.171], [.825, .228, -.339, -.199],
  [.890, .221, -.347, -.230], [.929, .203, -.349, -.249],
  [.953, .177, -.350, -.260], [.967, .145, -.340, -.278],
  [.970, .128, -.327, -.294],
];

const backTangents = backStations.map((station, i) => station.map((_, channel) => {
  const before = backStations[Math.max(0, i - 1)];
  const after = backStations[Math.min(backStations.length - 1, i + 1)];
  const left = (station[channel] - before[channel]) / (station[0] - before[0]);
  const right = (after[channel] - station[channel]) / (after[0] - station[0]);
  if (i === 0) return right;
  if (i === backStations.length - 1) return left;
  return left * right <= 0 ? 0 : 2 * left * right / (left + right);
}));

function backSection(height) {
  let index = 1;
  while (index < backStations.length - 1 && height > backStations[index][0]) index++;
  const a = backStations[index - 1];
  const b = backStations[index];
  const distance = b[0] - a[0];
  const t = (height - a[0]) / distance;
  const u = 1 - t;
  return a.map((value, i) => u * u * (1 + 2 * t) * value + t * t * (3 - 2 * t) * b[i]
    + distance * t * u * (u * backTangents[index - 1][i] - t * backTangents[index][i]));
}

function backSurface(height, u, front) {
  const [, half, rear, near] = backSection(height);
  const center = (rear + near) / 2;
  const curvature = Math.pow(Math.max(0, 1 - u ** 6), 1 / 4.5);
  const shoulder = 0.017 * u ** 2 * Math.exp(-((height - .55) ** 2) / .084);
  return [u * half, height, center + (front ? 1 : -1) * (near - rear) * .5 * curvature + shoulder];
}

function makeBack(chair, cloth, stitching) {
  const heights = [...new Set([...backStations.map(([height]) => height),
    ...Array.from({ length: 136 }, (_, i) => .287 + .005 * i)])].sort((a, b) => a - b);
  const rings = heights.map((height) => Array.from({ length: samples }, (_, i) => {
    const angle = 2 * Math.PI * i / samples;
    const sine = Math.sin(angle);
    const u = Math.sign(sine) * Math.pow(Math.abs(sine), .64);
    return backSurface(height, u, Math.cos(angle) >= 0);
  }));
  mesh(chair, "Crowned upholstered backrest", loft(rings, [0, 2]), cloth);
  const seam = (name, count, profile) => tube(chair, name, Array.from({ length: count }, (_, i) => {
    const [height, u] = profile(i / (count - 1));
    const point = backSurface(height, u, true);
    point[2] += .00095;
    return point;
  }), .00082, stitching);
  seam("Curved headrest seam", 42, (t) => {
    const u = .931 * (t * 2 - 1);
    return [.764 + .055 * u * u, u];
  });
  for (const side of [-1, 1]) {
    seam(`Lower back bolster seam ${side}`, 32,
      (t) => [.43 + .26 * t, side * (.52 + .42 * ease((t - .32) / .68))]);
  }
}

function makeSeat(chair, cloth, stitching, black) {
  const pivot = joint(chair, "Flip-up seat hinge", 0, .356, -.020);
  const profile = outline([.370, -.140], [
    [.388, -.145, .398, -.134, .401, -.116],
    [.410, -.013, .432, .150, dimensions.seatHeight, .255],
    [.440, .281, .424, .298, .404, .301],
    [.387, .303, .370, .300, .351, .295],
    [.332, .214, .323, .050, .313, -.097],
    [.312, -.121, .328, -.144, .370, -.140],
  ]);
  const section = (x) => profile.map((p) => {
    const edge = Math.max(0, (Math.abs(x) - .205) / .030);
    const roll = 1 - Math.sqrt(Math.max(0, 1 - edge ** 2));
    const backClearance = .018 * (1 - phase(p.y, -.141, -.066));
    return [x, p.x - .356 - roll * (p.x - .372) * .30,
      p.y + .020 + backClearance - roll * (p.y - .066) * .12];
  });
  const xs = [-.235, -.234, -.231, -.226, -.216, -.205, -.145, -.090, 0,
    .090, .145, .205, .216, .226, .231, .234, .235];
  mesh(pivot, "Sculpted seat cushion", loft(xs.map(section), [1, 2]), cloth);
  for (const side of [-1, 1]) {
    const line = section(side * .149).slice(8, 63).map(([x, y, z]) => [x, y + .0013, z + .0010]);
    tube(pivot, `Seat welt ${side}`, line, .00070, stitching);
    rod(chair, `Seat axle ${side}`, [side * .226, .356, -.020], [side * .268, .356, -.020], .014, black);
  }
  return pivot;
}

function makePanel(chair, name, lowX, highX, cloth, inner = false) {
  const skin = new THREE.Shape();
  skin.moveTo(-.272, .608);
  skin.bezierCurveTo(-.126, .620, .075, .633, .200, .645);
  skin.bezierCurveTo(.214, .646, .215, .637, .215, .623);
  skin.bezierCurveTo(.218, .482, .186, .332, .143, .223);
  skin.bezierCurveTo(.135, .207, .125, .206, .102, .213);
  skin.bezierCurveTo(.006, .226, -.081, .254, -.142, .281);
  skin.bezierCurveTo(-.150, .283, -.151, .292, -.157, .308);
  skin.bezierCurveTo(-.188, .390, -.246, .544, -.272, .608);
  skin.closePath();
  const bevel = inner ? .0015 : .004;
  const geometry = new THREE.ExtrudeGeometry(skin, {
    depth: highX - lowX - 2 * bevel,
    bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 14,
  });
  geometry.rotateY(-Math.PI / 2);
  if (inner) {
    geometry.scale(1, .962, .973);
  } else if (highX < 0) {
    // At the slot mouth the fabric cheeks turn inward instead of ending in a square block.
    const position = geometry.attributes.position;
    for (let i = 0; i < position.count; i++) {
      const taper = phase(position.getZ(i), .020, .210);
      const x = position.getX(i);
      const edge = THREE.MathUtils.clamp((x + highX - bevel - lowX) / (highX - lowX), 0, 1);
      position.setX(i, x - taper * .009 * edge);
    }
    geometry.computeVertexNormals();
  }
  mesh(chair, name, geometry, cloth, [highX - bevel, inner ? .014 : 0, inner ? -.009 : 0]);
}

function makeSides(chair, cloth, wood, steel, fastener) {
  const armPlan = roundedPlan(.072, -.274, .217, .014);
  const footPlan = roundedPlan(.075, -.164, .146, .033);
  for (const side of [-1, 1]) {
    const x = side * dimensions.armSpacing / 2;
    if (side < 0) {
      makePanel(chair, "Outer tablet-side panel", -.314, -.285, cloth);
      makePanel(chair, "Inner recessed tablet guard", -.258, -.249, cloth, true);
    } else {
      makePanel(chair, "Opposite upholstered panel", .243, .314, cloth);
    }

    board(chair, `Shaped beech armrest ${side}`, armPlan,
      [[.604, .978], [.608, 1], [.619, 1], [.624, .96], [.625, .93]], wood, [x, 0, 0],
      (u, y, v) => [u, y + .072 * (v + .272), v]);
    board(chair, `Stamped floor shoe ${side}`, footPlan,
      [[0, .90], [.003, 1], [.007, .98], [.011, .91], [.012, .69]], steel, [x, 0, -.010],
      (u, y, v) => [u, y + (y > .008 ? .010 * (1 - (v / .168) ** 2) : 0), v]);

    const post = [
      [.009, -.023], [.013, -.023], [.023, -.027],
      [.567, -.229], [.573, -.232],
    ].map(([y, z], i) => {
      const plan = roundedPlan(i === 0 || i === 4 ? .037 : .040, -.031, .031, .003);
      return plan.map((p) => [p.x, y, z + p.y]);
    });
    mesh(chair, `Raked steel support ${side}`, loft(post, [0, 2]), steel, [x, 0, 0]);
    for (const [label, y, z] of [["upper", .552, -.219], ["lower", .329, -.136]]) {
      rod(chair, `Panel screw ${label} ${side}`, [side * .312, y, z], [side * .318, y, z],
        .0081, fastener);
    }
  }
  // The seat axle bushing stops at the inner edge of the tablet pocket.
  rod(chair, "Inboard axle bushing", [-.267, .356, -.020], [-.250, .356, -.020], .015, steel);
}

function makeTablet(chair, wood, steel, aluminum) {
  const carrier = joint(chair, "Recessed tablet inner hinge", -.266, .6271, .18785);
  const roll = joint(carrier, "Recessed writing tablet roll hinge", 0, .0059, .01415);
  const worktop = joint(roll, "Writing tablet and mounting plate",
    -tabletPin.x, -tabletPin.y, .042 - tabletPin.z);
  rod(chair, "Recessed black hinge pin",
    [-.287, carrier.position.y, carrier.position.z], [-.248, carrier.position.y, carrier.position.z], .004, steel);
  const sleeveStart = .022;
  const sleeveEnd = .028;
  const shaftRoot = roll.position.clone().add(new THREE.Vector3(0, 0, sleeveStart));
  rod(carrier, "Fixed-length inner arm", [0, 0, 0], shaftRoot.toArray(), .0065, steel);
  const shaft = mesh(roll, "Satin silver support arm",
    new THREE.CapsuleGeometry(.0075, sleeveEnd - sleeveStart, 6, 20),
    aluminum, [0, 0, (sleeveEnd + sleeveStart) / 2]);
  shaft.rotation.x = Math.PI / 2;
  const plan = outline([.010, .037], [
    [.015, .015, .022, 0, .060, 0],
    [.111, .003, .216, .006, .273, .002],
    [.301, .001, .324, .010, .332, .044],
    [.344, .101, .342, .173, .329, .232],
    [.325, .252, .309, .268, .282, .269],
    [.194, .269, .119, .270, .057, .267],
    [.022, .265, .010, .252, .009, .228],
    [.003, .168, .007, .082, .010, .037],
  ]);
  const panel = board(worktop, "Rounded beech writing tablet", plan,
    [[.017, .975], [.019, .996], [.021, 1], [.028, 1], [.030, .994], [.031, .976]],
    wood, [0, 0, 0]);
  // Bring the rear edge closer to the armrest while retaining the rated deployed depth.
  const position = panel.geometry.attributes.position;
  let front = 0;
  for (let i = 0; i < position.count; i++) front = Math.max(front, position.getZ(i));
  panel.geometry.scale(.82, 1, .283 / front);
  const plate = new THREE.Shape();
  plate.moveTo(.003, .005);
  plate.lineTo(.103, .009);
  plate.quadraticCurveTo(.109, .011, .107, .020);
  plate.lineTo(.081, .101);
  plate.quadraticCurveTo(.078, .106, .071, .106);
  plate.lineTo(.049, .103);
  plate.lineTo(.014, .029);
  plate.lineTo(.003, .025);
  plate.closePath();
  const bracket = new THREE.ExtrudeGeometry(plate, {
    depth: .004, bevelThickness: .0012, bevelSize: .0012, bevelSegments: 3, steps: 1,
  });
  bracket.rotateX(Math.PI / 2);
  const plateOffset = -.014;
  mesh(worktop, "Triangular three-screw tablet mounting plate", bracket, aluminum, [0, .017, plateOffset]);
  for (const [x, z] of [[.042, .027], [.082, .029], [.069, .067]]) {
    rod(worktop, "Countersunk tablet plate screw", [x, .011, z + plateOffset], [x, .014, z + plateOffset],
      .0035, steel);
  }
  return { carrier, roll };
}

export function createChair() {
  const chair = new THREE.Group();
  chair.name = "PICASA Y70";
  const cloth = finish(0x282c30, .88);
  const stitching = finish(0x42454a, .86);
  const steel = finish(0x202126, .39, .46);
  const aluminum = finish(0xa6a7a5, .42, .62);
  const fastener = finish(0xa29887, .33, .77);
  const wood = finish(0xffffff, .39);
  wood.map = woodGrain();
  if (!wood.map) wood.color.setHex(0xdcb57b);
  makeBack(chair, cloth, stitching);
  makeSides(chair, cloth, wood, steel, fastener);
  const seat = makeSeat(chair, cloth, stitching, steel);
  const { carrier, roll } = makeTablet(chair, wood, steel, aluminum);
  const stowAngle = THREE.MathUtils.degToRad(160);
  const quarterTurn = Math.PI / 2;
  function applyPose(progress) {
    carrier.rotation.x = stowAngle * (1 - phase(progress, 0, .44));
    roll.rotation.z = quarterTurn * (1 - phase(progress, .44, .60));
    seat.rotation.x = -1.32 * (1 - phase(progress, .60, 1));
  }
  applyPose(0);
  return { chair, applyPose, seat, carrier, roll };
}
