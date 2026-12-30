import {
  BoxGeometry,
  type BufferGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

import type { ParkingPose } from "./architecture-types";
import type { Point } from "./types";

function vehicle() {
  const shell = new Group(),
    colors = new Map<number, BufferGeometry[]>();
  const part = (
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tire = false,
  ) => {
    const g = tire
      ? new CylinderGeometry(w, w, d, 16).rotateX(Math.PI / 2)
      : new BoxGeometry(w, h, d);
    let batch = colors.get(color);
    if (!batch) {
      batch = [];
      colors.set(color, batch);
    }
    batch.push(g.translate(x, y, z));
  };
  const paint = 0xf1a532,
    window = 0x1e4655,
    roof = 0xf9e8c8;
  part(paint, 0, 4.6, 0, 25, 7.6, 7.8);
  part(roof, 0, 8.56, 0, 24.6, 0.5, 7.6);
  part(0xfaf6e9, -1, 9.05, 0, 9, 0.6, 4);
  part(window, 12.56, 6, 0, 0.22, 3.6, 7.1);
  for (const side of [-1, 1]) {
    part(0xfffdf0, 0, 3.45, side * 3.94, 25, 0.65, 0.15);
    for (let i = 0; i < 6; i++)
      part(window, -10.2 + 3.5 * i, 6, side * 3.96, 3.06, 3.25, 0.15);
    part(window, 10.34, 4.5, side * 3.95, 2.6, 6.2, 0.21);
    part(0xfff9db, 12.58, 2.6, side * 2.6, 0.28, 1, 1.55);
    part(0x203c46, 11.9, 6.1, side * 4.48, 0.85, 1.4, 0.8);
    for (const x of [-7.9, 7.4]) {
      part(0x152732, x, 1.85, side * 3.84, 1.93, 0, 1.2, true);
      part(0xc1d1cb, x, 1.85, side * 4.5, 0.92, 0, 0.18, true);
    }
  }
  part(0x233c46, 12.58, 1.35, 0, 0.2, 0.6, 7.48);
  for (const [color, items] of colors) {
    const geometry = mergeGeometries(items);
    if (!geometry) throw new Error("Incompatible coach model geometry");
    shell.add(
      new Mesh(geometry, new MeshStandardMaterial({ color, roughness: 0.85 })),
    );
  }

  // Model dimensions in metres, with the front pointing along local +X.
  shell.scale.set(11.8 / 25.7, 3.32 / 9.43, 2.5 / 8.2);
  for (const mesh of shell.children)
    mesh.castShadow = mesh.receiveShadow = true;
  return shell;
}
export interface ShuttleGroup<Ride> {
  fid: string;
  rides: readonly Ride[];
}

interface ParkingLocation {
  p: Point;
  parking?: readonly ParkingPose[];
}

export class CoachFleet<Ride extends { key: string }> extends Group {
  readonly prototypeBus = vehicle();
  private readonly rides = new WeakMap<Object3D, Ride>();

  rideFor(object: Object3D): Ride | undefined {
    const bus = object.parent;
    return bus?.visible ? this.rides.get(bus) : undefined;
  }

  update(
    stops: readonly ShuttleGroup<Ride>[],
    locations: ReadonlyMap<string, ParkingLocation>,
  ) {
    let i = 0;
    for (const { fid, rides } of stops) {
      const f = locations.get(fid);
      if (!f?.parking?.length) continue;

      for (const [index, ride] of rides.entries()) {
        if (!this.children[i]) this.add(this.prototypeBus.clone());
        const slot = Math.min(index, f.parking.length - 1);
        const [east, north, bearing] = f.parking[slot],
          angle = (bearing * Math.PI) / 180;
        const bus = this.children[i],
          distance = 13.5 * (index - slot);
        bus.position.set(
          f.p[0] + east - Math.cos(angle) * distance,
          0.25,
          -f.p[1] - north + Math.sin(angle) * distance,
        );
        bus.rotation.y = angle;
        this.rides.set(bus, ride);
        bus.visible = true;
        i++;
      }
    }
    for (; i < this.children.length; i++) this.children[i].visible = false;
  }
}
