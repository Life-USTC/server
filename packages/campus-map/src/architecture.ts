import { Group } from "three";
import { structureBatch } from "./architecture-batch";
import { addCampusConnections } from "./architecture-connections";
import { featureStructures } from "./architecture-facades";
import { addSportsSurfaces } from "./architecture-sports";
import type { Campus } from "./types";

export { getStructureMesh, type StructureMesh } from "./architecture-batch";

export function structures(site: Campus) {
  const group = new Group();
  const detail = new Group();
  const batch = structureBatch();
  const [east, north] = site.origin;
  group.position.set(east, 0, -north);
  group.add(detail);

  const addFeature = featureStructures(site.origin, group, batch);
  for (const feature of site.features) {
    batch.setOwner(feature.id);
    addFeature(feature);
  }
  if (site.architecture) addCampusConnections(site.architecture, batch);
  addSportsSurfaces(site.surfaces, site.origin, batch);
  batch.addTo(group, detail);
  return { group, detail };
}
