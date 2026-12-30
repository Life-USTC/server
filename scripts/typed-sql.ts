import client from "@prisma/client/package.json";
import prisma from "@prisma/prisma7/package.json";
import { CryptoHasher } from "bun";

const digest = (text: string) =>
  new CryptoHasher("sha256").update(text).digest("hex");
const normalize = (text: string) => `${text.trim().replaceAll(/ +$/gm, "")}\n`;

export function nodeModule(code: string) {
  const edgeImport = 'from "@prisma/client/runtime/wasm-compiler-edge"';
  if (!code.includes(edgeImport))
    throw new Error("Unexpected Prisma Worker runtime import");
  return code.replace(edgeImport, 'from "@prisma/client/runtime/client"');
}

export function generatorInputs(schema: string) {
  return `${JSON.stringify({ prisma: prisma.version, client: client.version, schema: digest(schema) }, null, 2)}\n`;
}

export type Mode = "generate" | "check" | "offline";

// Keep the real generator as the authority for both runtimes. Offline builds
// restore the saved modules only after checking the inputs used to emit them.
export async function syncTypedSql(schema: string, mode: Mode, root = ".") {
  const snapshot = `${root}/prisma/typed-sql`;
  const source = `${root}/prisma/sql`;
  const inputs = Bun.file(`${snapshot}/inputs.json`);
  const expected = generatorInputs(schema);
  if (
    mode !== "generate" &&
    (!(await inputs.exists()) || (await inputs.text()) !== expected)
  )
    throw new Error(
      "Prisma version or schema changed. Run bun run sql:generate",
    );
  const names = new Set<string>();
  for (const file of new Bun.Glob("*.sql").scanSync(source)) {
    const name = file.replace(/\.sql$/, ".ts");
    names.add(name);
    const cached = Bun.file(`${snapshot}/${name}`);
    const worker = Bun.file(`${root}/src/generated/prisma/sql/${name}`);
    const tool = Bun.file(`${root}/src/generated/prisma-node/sql/${name}`);
    const header = `// SQL source SHA-256 ${digest(await Bun.file(`${source}/${file}`).text())}\n`;
    const stale = () => new Error(`Stale ${name}. Run bun run sql:generate`);
    if (mode === "offline") {
      if (!(await cached.exists())) throw stale();
      const code = await cached.text();
      if (!code.startsWith(header)) throw stale();
      await Bun.write(tool, nodeModule(code));
      await Bun.write(worker, code);
      continue;
    }
    const code = normalize(await worker.text());
    if (nodeModule(code) !== normalize(await tool.text()))
      throw new Error(`TypedSQL runtimes disagree for ${name}`);
    if (mode === "generate") await Bun.write(cached, header + code);
    else if (
      !(await cached.exists()) ||
      (await cached.text()) !== header + code
    )
      throw stale();
  }
  for (const file of new Bun.Glob("*.ts").scanSync(snapshot)) {
    if (!names.has(file))
      throw new Error(`Remove obsolete TypedSQL snapshot ${snapshot}/${file}`);
  }
  if (mode === "generate") await Bun.write(inputs, expected);
}
