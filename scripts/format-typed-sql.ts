import { format } from "sql-formatter";

for (const path of new Bun.Glob("prisma/sql/*.sql").scanSync(".")) {
  const text = await Bun.file(path).text();
  const formatted = `${format(text, { language: "postgresql", keywordCase: "upper", tabWidth: 2 }).trim()}\n`;
  if (formatted === text) continue;
  if (process.argv.includes("--write")) await Bun.write(path, formatted);
  else {
    console.error(`${path} needs formatting. Run bun run sql:format`);
    process.exitCode = 1;
  }
}
