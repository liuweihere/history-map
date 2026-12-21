import path from "node:path";
import { fileURLToPath } from "node:url";
import { exportHistory } from "./knowledge-compiler/index.ts";

async function main() {
  const result = await exportHistory();
  console.log(`Exported ${result.counts.stories} history story bundle(s) successfully.`);
  console.log(
    `Exported ${result.counts.poems} poem(s) and ${result.counts.footprints} footprint(s).`,
  );
}

const isMainModule = fileURLToPath(import.meta.url) === path.resolve(process.argv[1] ?? "");
if (isMainModule) {
  main().catch((error) => {
    const detail = Array.isArray(error?.issues)
      ? error.issues
          .map((issue) => `${(issue.path ?? []).join(".") || "(root)"} ${issue.message}`)
          .join("\n")
      : error instanceof Error
        ? error.message
        : String(error);
    console.error(`export-history-data: ${detail}`);
    process.exit(1);
  });
}
