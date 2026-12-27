import {
  BoxGeometry,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Path,
  Shape,
  Vector2,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { floorStep } from "./world.js";

const palette = {
  light: {
    slab: 0xc3af93,
    rim: 0x9e876a,
    corridor: 0xe5d9c5,
    room: 0xa0cccb,
    support: 0xd6c6ad,
    wall: 0xcfbda0,
    cutEdge: 0xf5e5ca,
    selected: 0x076572,
    entry: 0x237964,
    stair: 0xbb8851,
    lift: 0x577e9a,
    fitting: 0xf5eee3,
  },
  dark: {
    slab: 0x596e79,
    rim: 0x40535f,
    corridor: 0x505e68,
    room: 0x365d62,
    support: 0x655a52,
    wall: 0x738c96,
    cutEdge: 0xb3c5cc,
    selected: 0x076572,
    entry: 0x65c3a5,
    stair: 0xe4ab69,
    lift: 0x7da9d5,
    fitting: 0xbdcbd1,
  },
};

function shapeFor(ring) {
  return ring.map(([x, y]) => new Vector2(x, y));
}

function volume(ring, holes, base, height) {
  const shape = new Shape(shapeFor(ring));
  shape.holes = (holes || []).map((hole) => new Path(shapeFor(hole)));
  return new ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false,
  })
    .rotateX(-Math.PI / 2)
    .translate(0, base, 0);
}

function box(width, height, length) {
  const indexed = new BoxGeometry(width, height, length);
  const geometry = indexed.toNonIndexed();
  indexed.dispose();
  return geometry;
}

function part(group, geometries, material) {
  if (!geometries.length) return;
  const merged =
    geometries.length > 1 ? mergeGeometries(geometries) : geometries[0];
  if (geometries.length > 1) {
    for (const geometry of geometries) geometry.dispose();
  }
  const mesh = new Mesh(merged, material);
  group.add(mesh);
  return mesh;
}

// One unit box per material. Wall segments differ only by their transform.
function walls(group, rings, base, height, thickness, material) {
  const count = rings.reduce((n, ring) => n + ring.length, 0);
  if (!count) return;
  const mesh = new InstancedMesh(new BoxGeometry(), material, count);
  const transform = new Matrix4();
  let index = 0;
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const [x, y] = ring[i];
      const [u, v] = ring[(i + 1) % ring.length];
      const span = Math.hypot(u - x, v - y);
      if (span < 0.1) continue;
      transform.makeRotationY(Math.atan2(v - y, u - x));
      transform.scale({ x: span + thickness / 2, y: height, z: thickness });
      transform.setPosition((x + u) / 2, base + height / 2, -(y + v) / 2);
      mesh.setMatrixAt(index++, transform);
    }
  }
  mesh.count = index;
  group.add(mesh);
}

function shapedParts(group, items, base, height, material) {
  part(
    group,
    items.map(([ring, ...holes]) => volume(ring, holes, base, height)),
    material,
  );
}

function facilityMeshes(group, facilities, top, materials) {
  const batches = new Map();
  for (const { kind, p, angle = 0 } of facilities) {
    if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
    const facing = Number.isFinite(angle) ? angle : 0;
    const add = (color, w, h, d, x, z, y, slope = 0) => {
      const geometry = box(w, h, d)
        .rotateX(slope)
        .translate(x, y, z)
        .rotateY(facing)
        .translate(p[0], top, -p[1]);
      if (!batches.has(color)) batches.set(color, []);
      batches.get(color).push(geometry);
    };
    if (kind === "stairs") {
      // A miniature flight denotes the documented location. Its dimensions
      // are conventional and do not imply the stair's rise or travel direction.
      for (let i = 0; i < 7; i++) {
        const height = 0.16 * (i + 1);
        add("stair", 1.45, height, 0.34, 0, i * 0.33 - 0.99, height / 2);
      }
      for (const x of [-0.78, 0.78]) {
        add("fitting", 0.11, 0.67, 0.11, x, -0.98, 0.34);
        add("fitting", 0.11, 1.6, 0.11, x, 0.98, 0.8);
        add("fitting", 0.11, 0.11, 2.25, x, 0, 1.14, -0.45);
      }
    } else if (kind === "lift") {
      add("lift", 1.7, 1.75, 1.15, 0, 0, 0.88);
      for (const x of [-0.29, 0.29]) {
        add("fitting", 0.55, 1.38, 0.13, x, 0.61, 0.75);
      }
    } else if (kind === "entry") {
      for (const x of [-0.78, 0.78]) {
        add("entry", 0.2, 1.35, 0.36, x, 0, 0.68);
      }
      add("entry", 1.77, 0.19, 0.36, 0, 0, 1.36);
      add("fitting", 1.45, 0.05, 0.65, 0, 0.1, 0.025);
    }
  }
  for (const [color, geometries] of batches) {
    part(group, geometries, materials[color]);
  }
}

function makeDetails(layer, plan, top) {
  const group = new Group();
  layer.add(group);
  const height = Math.min(1.5, top * 0.36);
  const rooms = Object.values(plan.rooms);
  shapedParts(
    group,
    rooms.map(({ ring }) => [ring]),
    top + 0.004,
    0.035,
    layer.materials.room,
  );
  shapedParts(
    group,
    plan.extra.map((ring) => [ring]),
    top + 0.006,
    0.032,
    layer.materials.support,
  );
  const rings = rooms.map(({ ring }) => ring);
  walls(group, rings, top, height, 0.22, layer.materials.wall);
  walls(group, rings, top + height, 0.075, 0.24, layer.materials.cutEdge);
  facilityMeshes(group, plan.facilities || [], top, layer.materials);
  return group;
}

class FloorLayer extends Group {
  constructor(plan, level, origin, step, voidLevels, footprint, dark) {
    super();
    this.plan = plan;
    this.level = level;
    this.originZ = -origin[1];
    this.step = step;
    this.position.set(origin[0], 0.25 + (level - 1) * step, this.originZ);
    this.renderOrder = level;
    this.materials = Object.fromEntries(
      Object.keys(palette.light).map((key) => [
        key,
        key === "selected"
          ? new MeshBasicMaterial()
          : new MeshStandardMaterial({ roughness: 0.95 }),
      ]),
    );
    this.setDark(dark);
    this.voidLevels = voidLevels;
    this.footprint = footprint;
  }

  buildSlab() {
    const { plan, step, footprint, voidLevels } = this;
    const base = 0.045;
    const rimHeight = Math.min(step * 0.22, 0.85);
    if (voidLevels > 0) {
      // The mapped footprint provides exterior context below a sparse plan.
      // The untraced storeys remain a single, unlabelled shell.
      shapedParts(
        this,
        footprint,
        -voidLevels * step,
        voidLevels * step,
        this.materials.rim,
      );
    }
    shapedParts(
      this,
      [[plan.outline, ...plan.holes]],
      base,
      step - base - 0.1,
      this.materials.slab,
    );
    shapedParts(
      this,
      [[plan.outline, ...plan.holes]],
      step - 0.1,
      0.1,
      this.materials.corridor,
    );
    walls(
      this,
      [plan.outline],
      step - 0.18,
      rimHeight,
      0.3,
      this.materials.rim,
    );
    walls(
      this,
      [plan.outline],
      step + rimHeight - 0.18,
      0.065,
      0.32,
      this.materials.cutEdge,
    );
  }

  setDark(dark) {
    const colors = dark ? palette.dark : palette.light;
    for (const [key, material] of Object.entries(this.materials)) {
      material.color.setHex(colors[key]);
    }
  }

  expose(room) {
    this.details ??= makeDetails(this, this.plan, this.step);
    if (this.room === room) return;
    this.room = room;
    if (this.activeRoom) {
      this.activeRoom.geometry.dispose();
      this.activeRoom.removeFromParent();
      this.activeRoom = null;
    }
    const selected = this.plan.rooms[room];
    if (selected) {
      this.activeRoom = part(
        this.details,
        [volume(selected.ring, [], this.step + 0.039, 0.023)],
        this.materials.selected,
      );
    }
  }

  draw(progress, end, room, zoom) {
    const phase = Math.max(0, Math.min(1, progress - this.level + 1));
    this.visible = phase > 0;
    if (!this.visible) return;
    if (!this.children.length) this.buildSlab();
    const lift = 1 - phase * phase * (3 - 2 * phase);
    this.position.y = 0.25 + (this.level - 1 + lift * 1.75) * this.step;
    this.position.z = this.originZ - (lift * 32) / zoom;
    const alpha = Math.min(1, phase * 1.3);
    const exposed = this.level === end && progress < this.level + 0.6;
    if (exposed) this.expose(room);
    if (this.details) this.details.visible = exposed;
    if (this.alpha === alpha) return;
    this.alpha = alpha;
    const transparent = alpha < 1;
    for (const material of Object.values(this.materials)) {
      material.opacity = alpha;
      if (material.transparent !== transparent) {
        material.transparent = transparent;
        material.depthWrite = !transparent;
        material.needsUpdate = true;
      }
    }
  }

  dispose() {
    this.traverse((object) => {
      if (object.isInstancedMesh) object.dispose();
      object.geometry?.dispose();
    });
    for (const material of Object.values(this.materials)) material.dispose();
  }
}

export class IndoorSection extends Group {
  constructor(building, origin, level, room, reducedMotion, dark) {
    super();
    this.buildingId = building.id;
    this.step = floorStep(building);
    this.end = level;
    this.start = level;
    this.progress = level;
    this.room = room;
    this.reducedMotion = reducedMotion;
    this.duration = 0;
    this.started = null;
    const [x, y] = origin;
    const footprint = building.poly.map((polygon) =>
      polygon.map((ring) => ring.map(([u, v]) => [u - x, v - y])),
    );
    let previous = 0;
    for (const [key, plan] of Object.entries(building.indoor)) {
      const floor = Number(key);
      this.add(
        new FloorLayer(
          plan,
          floor,
          origin,
          this.step,
          floor - previous - 1,
          footprint,
          dark,
        ),
      );
      previous = floor;
    }
  }

  select(level, room) {
    this.room = room;
    if (this.end === level) return;
    const distance = Math.abs(level - this.progress);
    this.start = this.progress;
    this.duration = this.reducedMotion ? 0 : Math.min(460, 280 + 45 * distance);
    this.started = null;
    this.end = level;
  }

  draw(now, zoom) {
    this.started ??= now;
    const phase = this.duration
      ? Math.min(1, (now - this.started) / this.duration)
      : 1;
    this.progress = this.start + (this.end - this.start) * phase;
    for (const layer of this.children) {
      layer.draw(this.progress, this.end, this.room, zoom);
    }
    return phase < 1;
  }

  setDark(dark) {
    for (const layer of this.children) layer.setDark(dark);
  }

  dispose() {
    for (const layer of this.children) layer.dispose();
    this.removeFromParent();
  }
}
