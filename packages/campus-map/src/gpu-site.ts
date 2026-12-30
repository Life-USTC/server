import {
  BufferGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  type Material,
  Mesh,
  MeshStandardMaterial,
  Path,
  Shape,
  SkinnedMesh,
  Vector2,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { structures } from "./architecture";
import { capturePalette, type Palette, stylePalette } from "./gpu-resources";
import type { Campus, MultiPolygon, WorldFeature } from "./types";

export function groupLines<T extends { poly?: MultiPolygon }>(
  items: T[],
  height: number | ((item: T) => number),
  color: number,
  opacity = 1,
) {
  const positions: number[] = [];
  for (const item of items) {
    const h = typeof height === "function" ? height(item) : height;
    for (const poly of item.poly || []) {
      for (const ring of poly) {
        for (let i = 0; i < ring.length; i++) {
          const x = ring[i];
          const y = ring[(i + 1) % ring.length];
          positions.push(x[0], h, -x[1], y[0], h, -y[1]);
        }
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  return new LineSegments(
    geometry,
    new LineBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
    }),
  );
}

export function guessMesh<T extends Material>(
  feature: { poly: MultiPolygon; h: number; baseHeight?: number },
  material: T,
) {
  const shapes = feature.poly.map(([outline, ...holes]) => {
    const shape = new Shape(outline.map(([x, y]) => new Vector2(x, y)));
    for (const ring of holes) {
      shape.holes.push(new Path(ring.map(([x, y]) => new Vector2(x, y))));
    }
    return shape;
  });
  const mesh = new Mesh(
    new ExtrudeGeometry(shapes, {
      depth: feature.h - (feature.baseHeight ?? 0),
      bevelEnabled: false,
      curveSegments: 1,
    }),
    material,
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.12;
  return mesh;
}

export type RenderTarget = {
  id?: string;
  material: Material | Material[];
  candidate?: boolean;
  bespoke?: boolean;
  batched?: boolean;
};

export type CampusPart = {
  frame: Group;
  site: Campus;
  roofs: LineSegments<BufferGeometry, LineBasicMaterial>;
  edge: LineSegments<BufferGeometry, LineBasicMaterial>;
  guesses: Group;
  group: Group;
  detail: Group;
  palette: Palette;
  structurePalette: Palette;
  elevated: Set<string>;
  targets: Map<Mesh, RenderTarget>;
};

function addCampusVolumes(
  site: Campus,
  scene: Group,
  targets: Map<Mesh, RenderTarget>,
) {
  const [x, y] = site.origin;
  const finishes = new Map<number, MeshStandardMaterial>();

  function addVolume(
    id: string,
    poly: MultiPolygon,
    base: number,
    top: number,
    color: number,
  ) {
    let material = finishes.get(color);
    if (!material) {
      material = new MeshStandardMaterial({ color });
      finishes.set(color, material);
    }
    const mesh = guessMesh({ poly, h: top, baseHeight: base }, material);
    mesh.position.set(-x, base, y);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    targets.set(mesh, { id, material });
    scene.add(mesh);
  }

  for (const feature of site.features) {
    if (feature.skin) {
      const volumes: NonNullable<WorldFeature["volumes"]> =
        feature.volumes ??
        (feature.h === undefined ? [] : [[0.3, feature.h + 0.3, feature.skin]]);
      for (const [base, top, wall, ring, cap] of volumes) {
        const poly: MultiPolygon | undefined = ring
          ? [[ring.map(([u, v]) => [x + u, y + v])]]
          : feature.poly;
        if (!poly) continue;
        const cornice = Math.min(0.55, (top - base) * 0.2);
        addVolume(feature.id, poly, base, top - cornice, wall);
        addVolume(feature.id, poly, top - cornice, top, cap || 0xe4e2db);
      }
    } else if (
      feature.poly &&
      feature.h !== undefined &&
      (feature.localMesh ||
        feature.court ||
        feature.terrace ||
        feature.baseHeight != null)
    ) {
      const base = feature.baseHeight ?? 0.3;
      addVolume(
        feature.id,
        feature.poly,
        base,
        base + feature.h - (feature.baseHeight ?? 0),
        feature.terrace
          ? 0xa7c28f
          : feature.baseHeight != null
            ? 0x76aaa3
            : 0xece4d9,
      );
    }
  }
}

function batchCampusMeshes(
  scene: Group,
  features: ReadonlyMap<string, WorldFeature>,
  targets: Map<Mesh, RenderTarget>,
) {
  const frame = new Group();
  frame.add(scene);
  scene.updateMatrixWorld(true);
  const batches = new Map<string, Mesh[]>();
  scene.traverse((mesh) => {
    if (
      !(mesh instanceof Mesh) ||
      mesh instanceof SkinnedMesh ||
      Array.isArray(mesh.material)
    )
      return;
    const target = targets.get(mesh);
    if (target?.id && features.get(target.id)?.hasPlan) return;
    const key = [
      mesh.material.uuid,
      mesh.castShadow,
      !!mesh.geometry.index,
      ...Object.keys(mesh.geometry.attributes),
    ].join(":");
    const batch = batches.get(key);
    if (batch) batch.push(mesh);
    else batches.set(key, [mesh]);
  });
  for (const meshes of batches.values()) {
    if (meshes.length < 2) continue;
    const parts = meshes.map((mesh) =>
      mesh.geometry.clone().applyMatrix4(mesh.matrixWorld),
    );
    const geometry = mergeGeometries(parts);
    for (const part of parts) part.dispose();
    if (!geometry) continue;
    const batch = new Mesh(geometry, meshes[0].material);
    batch.castShadow = meshes[0].castShadow;
    batch.receiveShadow = true;
    frame.add(batch);
    for (const mesh of meshes) {
      mesh.visible = false;
      const target = targets.get(mesh);
      if (target) target.batched = true;
    }
  }
  return frame;
}

export function createCampusPart(
  site: Campus,
  scene: Group,
  dark: boolean,
): CampusPart {
  const targets = new Map<Mesh, RenderTarget>();
  const features = new Map(
    site.features.map((feature) => [feature.id, feature]),
  );
  const remove: Mesh[] = [];
  scene.traverse((mesh) => {
    if (!(mesh instanceof Mesh)) return;
    const metadata: Record<string, unknown> = mesh.userData;
    const id = typeof metadata.osm === "string" ? metadata.osm : undefined;
    const feature = id === undefined ? undefined : features.get(id);
    if (feature?.skin || feature?.model || feature?.court || feature?.terrace) {
      remove.push(mesh);
      return;
    }
    if (
      feature?.h &&
      typeof metadata.displayHeight === "number" &&
      metadata.displayHeight
    ) {
      mesh.scale.y *= (feature.h + 0.35) / (metadata.displayHeight + 0.35);
    }
    mesh.receiveShadow = true;
    if (metadata.role === "building" || metadata.role === "landmark") {
      mesh.castShadow = true;
      targets.set(mesh, {
        id,
        material: mesh.material,
        bespoke:
          metadata.role === "landmark" || metadata.heightBasis === "landmark",
      });
    }
  });
  for (const mesh of remove) mesh.removeFromParent();
  addCampusVolumes(site, scene, targets);

  // Keep the original meshes for picking and batch the static draw surfaces.
  const frame = batchCampusMeshes(scene, features, targets);
  const [x, y] = site.origin;
  scene.position.set(x, 0, -y);
  scene.updateMatrixWorld(true);
  for (const mesh of frame.children)
    if (mesh !== scene) mesh.position.copy(scene.position);
  scene.traverse((object) => {
    object.matrixAutoUpdate = false;
    object.matrixWorldAutoUpdate = false;
  });
  const buildings = site.features.filter(
    (feature) =>
      feature.kind === "building" &&
      feature.how !== "landmark" &&
      !feature.model &&
      !feature.volumes,
  );
  const roofs = groupLines(
    buildings,
    (feature) => (feature.h ?? 0) + 0.44,
    0x4a6f68,
    0.41,
  );
  const edge = groupLines([{ poly: site.border }], 0.11, 0x437f71, 0.85);
  frame.add(roofs, edge);
  const guesses = new Group();
  const guessMaterial = new MeshStandardMaterial({
    color: 0xe7c998,
    roughness: 1,
    transparent: true,
    opacity: 0.8,
  });
  for (const feature of site.features) {
    if (
      feature.kind !== "candidate" ||
      !feature.poly ||
      feature.h === undefined
    )
      continue;
    const mesh = guessMesh(
      { poly: feature.poly, h: feature.h, baseHeight: feature.baseHeight },
      guessMaterial,
    );
    targets.set(mesh, {
      id: feature.id,
      material: guessMaterial,
      candidate: true,
    });
    guesses.add(mesh);
  }
  if (!guesses.children.length) guessMaterial.dispose();
  frame.add(guesses);
  guesses.visible = false;
  const { group, detail } = structures(site);
  const structurePalette = capturePalette(group, {
    tint: 0x657782,
    localMaterials: true,
  });
  const palette = capturePalette(frame);
  stylePalette(palette, dark);
  stylePalette(structurePalette, dark);
  frame.add(group);
  return {
    frame,
    site,
    roofs,
    edge,
    guesses,
    group,
    detail,
    palette,
    structurePalette,
    targets,
    elevated: new Set(
      site.features
        .filter((feature) => feature.paths?.length)
        .map((feature) => feature.id),
    ),
  };
}
