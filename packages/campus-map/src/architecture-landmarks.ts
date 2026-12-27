import {
  brick,
  concrete,
  frame,
  glass,
  roof,
  type StructureBatch,
  stone,
} from "./architecture-batch";
import type { Point } from "./types";

type HallPainter = (
  east: number,
  north: number,
  width: number,
  depth: number,
  height: number,
  color: number,
  roofColor?: number,
) => void;

type LandmarkPainter = Pick<StructureBatch, "part" | "beam"> & {
  hall: HallPainter;
};

export function addArena(
  [x, y]: Point,
  platform: number,
  training: number,
  lobby: number,
  { part, beam, hall }: LandmarkPainter,
) {
  hall(x, y + 6, 64, 60, 21, brick, concrete);
  part(x - 37.7, y, 0, 10.5, 94, platform - 1, brick);
  hall(x, y - 34, 65, 26, training, stone);
  hall(x, y + 42, 65, 11, lobby, glass);
  part(x, y + 6, 21.4, 68, 62, 1.6, roof);
  for (let i = -4; i <= 4; i++)
    for (let j = -4; j <= 4; j++) {
      part(x + i * 7, y + 6 + j * 6.4, 23, 6.3, 5.8, 0.38, 0xdba77d);
      part(
        x + i * 7,
        y + 6 + j * 6.4,
        23.38,
        5.95,
        5.4,
        0.16,
        Math.abs(i - j) < 2 && Math.abs(i + j) < 5 ? 0x708ea4 : 0xe4b284,
      );
    }
  for (const side of [-1, 1])
    for (let i = -3; i <= 3; i++) {
      const u = x + side * 33,
        v = y + 6 + i * 8.5;
      part(u, v, 0, 1.3, 1.4, 16, brick);
      for (const k of [-1, 1])
        beam([u, v, 13], [u, v + k * 4.1, 22], 0.9, 0.9, brick);
    }
  for (let i = -7; i <= 7; i++)
    part(x + i * 4.3, y - 24.4, 14, 0.95, 1, 7.9, brick);
  for (let i = -6; i <= 6; i++)
    part(x + i * 4.7, y - 34, 14.3, 0.55, 23, 0.35, concrete);
}

export function addSportsComplex(
  [x, y]: Point,
  { part, beam, hall }: LandmarkPainter,
) {
  hall(x + 34, y - 2, 84, 97, 8, stone);
  hall(x - 54, y + 1, 68, 58, 6, stone);
  part(x - 15, y, 6.03, 10.5, 24, 0.42, 0xbab3a2);
  for (const side of [-1, 1]) {
    for (const offset of [-4.3, 4.3])
      part(x - 15 + offset, y + side * 9, 0, 0.65, 0.65, 6.05, concrete);
    for (const edge of [-20, -10]) {
      part(x + edge, y + side * 8.5, 7.45, 0.14, 7, 0.13, frame);
      for (let j = 0; j <= 5; j++)
        part(x + edge, y + side * (5 + j * 1.4), 6.45, 0.12, 0.12, 1, frame);
    }
    part(x - 13, y + side * 5, 7.31, 5, 0.16, 0.18, frame);
  }
  for (let j = 0; j < 11; j++)
    part(
      x - 12.1 + j * 0.38,
      y,
      6.45,
      0.4,
      9.8,
      (j + 1) * 0.18,
      j % 2 ? stone : concrete,
    );
  hall(x + 32, y + 33, 66, 32, 9, frame);
  part(x + 32, y - 10, 8.4, 76, 71, 9.4, brick);
  part(x + 32, y - 10, 17.8, 80, 74, 1.1, 0x8e4334);
  part(x + 33.5, y - 10, 19, 88, 84, 5, 0xc65b3f, 0, "canopy");
  part(x + 33.5, y - 10, 18.9, 36, 24, 0.42, 0x8ba9bb);
  for (let j = -5; j <= 5; j++)
    part(
      x + 33.5 + j * 3.3,
      y - 10,
      19.32,
      0.18,
      15.2 + 5.9 * (j / 5) ** 2,
      0.09,
      concrete,
      0,
      "near",
    );
  for (let j = -3; j <= 3; j++)
    part(
      x + 33.5,
      y - 10 + j * 3,
      19.32,
      26 + 4 * (j / 3) ** 2,
      0.18,
      0.09,
      concrete,
      0,
      "near",
    );
  for (let i = -6; i <= 6; i++)
    beam(
      [x + 32 + i * 0.65, y - 56, 0.3],
      [x + 32 + i * 2.55, y - 51, 20],
      0.55,
      0.65,
      0x954132,
    );
  part(x - 49, y + 3, 6.4, 46, 46, 5.8, 0x808f9e, 0, "round");
  part(x - 49, y + 3, 12.2, 46.6, 46.6, 0.55, 0x9ba9bb, 0, "round");
  part(x - 49, y + 3, 12.75, 16, 16, 0.45, 0xb7d4e0, 0, "round");
  for (let j = 0; j < 24; j++) {
    const a = (j * Math.PI) / 12;
    part(
      x - 49 + Math.cos(a) * 15.5,
      y + 3 + Math.sin(a) * 15.5,
      12.75,
      14.8,
      0.12,
      0.09,
      0x8296a6,
      a,
      "near",
    );
  }
  for (let j = -7; j <= 7; j++)
    part(x + 32 + j * 4.5, y + 38, 9.45, 3.1, 26, 1.7, roof);
  for (let j = 0; j < 25; j++)
    part(x - 87 + j * 2.8, y - 28.3, 0.3, 0.62, 1, 6.1, roof);
}
