import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  type Object3D,
  Quaternion,
  Vector3,
} from "three";
import type { ShapeKey } from "./architecture-types";

export const stone = 0xece7dc;
export const glass = 0x60858c;
export const frame = 0x385861;
export const brick = 0xb4644b;
export const roof = 0xf3f0e9;
export const concrete = 0xcbc7b9;
export const lawn = 0x83ac7f;

type LocalPoint3 = [east: number, north: number, height: number];
type BatchItem = { transform: Matrix4; color: number; owner: string | null };

type StructureData = {
  owners: (string | null)[];
  restored?: [index: number, matrix: Matrix4][];
};

export type StructureMesh = InstancedMesh<
  BufferGeometry,
  MeshStandardMaterial
> & {
  userData: StructureData;
};

const structures = new WeakSet<Object3D>();

export function instancedStructure(
  geometry: BufferGeometry,
  material: MeshStandardMaterial,
  owners: StructureData["owners"],
): StructureMesh {
  const mesh = Object.assign(
    new InstancedMesh(geometry, material, owners.length),
    {
      userData: { owners },
    },
  );
  structures.add(mesh);
  return mesh;
}

function isStructureMesh(object: Object3D): object is StructureMesh {
  return structures.has(object);
}

export function getStructureMesh(object: Object3D): StructureMesh | undefined {
  return isStructureMesh(object) ? object : undefined;
}

const up = new Vector3(0, 1, 0);
function canopy() {
  const vertices: number[] = [];
  const indices: number[] = [];
  const steps = 24;
  for (let side = 0; side < 4; side++) {
    const start = vertices.length / 3;
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * 2 - 1;
      for (let j = 0; j <= steps; j++) {
        const u = j / steps;
        const [halfWidth, halfDepth] = side % 2 ? [0.14, 0.2] : [0.2, 0.14];
        let x = t * (0.5 + (halfWidth - 0.5) * u),
          z = 0.5 + u * (halfDepth - 0.5 - 0.044 * (1 - t * t));
        for (let k = 0; k < side; k++) [x, z] = [-z, x];
        vertices.push(
          x,
          0.5 -
            u * 0.93 -
            (1 - t * t) * (0.3 * (1 - u) + 0.11 * Math.sin(Math.PI * u)),
          z,
        );
        if (i && j) {
          const a = start + (i - 1) * (steps + 1) + j - 1,
            b = a + steps + 1;
          indices.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
export function structureBatch() {
  const batches = new Map<ShapeKey, BatchItem[]>();
  let owner: string | null = null;

  function append(key: ShapeKey, item: BatchItem) {
    let batch = batches.get(key);
    if (!batch) {
      batch = [];
      batches.set(key, batch);
    }
    batch.push(item);
  }

  function part(
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    h: number,
    color: number,
    angle = 0,
    key: ShapeKey = "box",
  ) {
    const transform = new Matrix4()
      .makeRotationY(angle)
      .scale(new Vector3(w, h, d))
      .setPosition(x, z + h / 2, -y);
    append(key, { transform, color, owner });
  }
  function beam(
    a: LocalPoint3,
    b: LocalPoint3,
    width: number,
    depth: number,
    color: number,
    key: ShapeKey = "box",
  ) {
    const p = new Vector3(a[0], a[2], -a[1]),
      q = new Vector3(b[0], b[2], -b[1]),
      dir = q.clone().sub(p);
    const mat = new Matrix4().compose(
      p.lerp(q, 0.5),
      new Quaternion().setFromUnitVectors(up, dir.clone().normalize()),
      new Vector3(width, dir.length(), depth),
    );
    append(key, { transform: mat, color, owner });
  }
  function addTo(group: Object3D, detail: Object3D) {
    const material = new MeshStandardMaterial({ roughness: 0.88 });
    for (const [key, items] of batches) {
      const mesh = instancedStructure(
        key === "canopy"
          ? canopy()
          : key === "round"
            ? new CylinderGeometry(0.5, 0.5, 1, 36)
            : new BoxGeometry(),
        material,
        items.map((item) => item.owner),
      );
      items.forEach(({ transform, color }, i) => {
        mesh.setMatrixAt(i, transform);
        mesh.setColorAt(i, new Color(color));
      });
      mesh.castShadow = key !== "near";
      mesh.receiveShadow = true;
      (key === "near" ? detail : group).add(mesh);
    }
  }

  return {
    part,
    beam,
    addTo,
    setOwner(value: string | null) {
      owner = value;
    },
  };
}

export type StructureBatch = ReturnType<typeof structureBatch>;
