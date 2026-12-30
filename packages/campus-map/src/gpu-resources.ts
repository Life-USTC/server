import {
  type BufferGeometry,
  Color,
  InstancedMesh,
  Line,
  type Material,
  Mesh,
  type Object3D,
  Points,
  Texture,
} from "three";

// Scene colors follow the material names in the campus model assets.
const nightColors: Record<string, number | undefined> = {
  ground: 0x25383d,
  grass: 0x2e453b,
  paved: 0x38494e,
  water: 0x315468,
  pitch: 0x345047,
  track: 0x75594d,
  line: 0x9bb7ac,
  walk: 0x3b4d50,
  road: 0x405155,
  building: 0x52636c,
  home: 0x52636c,
  class: 0x4a7274,
  library: 0x4c6879,
  service: 0x536764,
  culture: 0x67647b,
  food: 0x756852,
  sport: 0x4e6976,
  clinic: 0x775f62,
};

export type Palette = Map<Color, { light: Color; dark: Color }>;

function hasGeometry(object: Object3D): object is Mesh | Line | Points {
  return (
    object instanceof Mesh || object instanceof Line || object instanceof Points
  );
}

function materialsFor(material: Material | Material[]): Material[] {
  return Array.isArray(material) ? material : [material];
}

export function capturePalette(
  root: Object3D,
  {
    tint,
    localMaterials = false,
  }: { tint?: number; localMaterials?: boolean } = {},
): Palette {
  const colors: Palette = new Map();
  const clones = new Map<Material, Material>();
  const tintColor = tint === undefined ? null : new Color(tint);
  root.traverse((object) => {
    if (!hasGeometry(object)) return;
    if (
      localMaterials &&
      !Array.isArray(object.material) &&
      object.material.vertexColors
    ) {
      // The architecture builder shares the tunnel material between renderers.
      const shared = object.material;
      let clone = clones.get(shared);
      if (!clone) {
        clone = shared.clone();
        clones.set(shared, clone);
      }
      object.material = clone;
    }
    for (const material of materialsFor(object.material)) {
      if (
        !("color" in material) ||
        !(material.color instanceof Color) ||
        colors.has(material.color)
      )
        continue;
      const light = material.color.clone();
      const night = Object.hasOwn(nightColors, material.name)
        ? nightColors[material.name]
        : undefined;
      const dark = tintColor
        ? light.clone().multiply(tintColor)
        : night !== undefined
          ? new Color(night)
          : new Color(0x52636c).lerp(light, 0.065);
      colors.set(material.color, { light, dark });
    }
  });
  return colors;
}

export function stylePalette(palette: Palette | null, dark: boolean) {
  if (!palette) return;
  for (const [color, shades] of palette)
    color.copy(dark ? shades.dark : shades.light);
}

export function disposeSceneResources(
  roots: readonly Object3D[],
  additionalMaterials: Iterable<Material> = [],
) {
  const instances = new Set<InstancedMesh>();
  const materials = new Set(additionalMaterials);
  const geometries = new Set<BufferGeometry>();
  const textures = new Set<Texture>();
  for (const root of roots) {
    root.traverse((object) => {
      if (!hasGeometry(object)) return;
      if (object instanceof InstancedMesh) instances.add(object);
      geometries.add(object.geometry);
      for (const material of materialsFor(object.material))
        materials.add(material);
    });
  }
  for (const mesh of instances) mesh.dispose();
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) {
    const values: unknown[] = Object.values(material);
    for (const value of values)
      if (value instanceof Texture) textures.add(value);
    material.dispose();
  }
  for (const texture of textures) texture.dispose();
}
