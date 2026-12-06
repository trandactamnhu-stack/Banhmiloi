import fs from "fs";
import path from "path";
import { Client } from "pg";

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

async function main() {
  loadEnvLocal();
  const mode = process.argv[2];
  if (mode !== "migrate" && mode !== "seed") {
    console.error("Usage: tsx scripts/db-apply.ts <migrate|seed>");
    process.exit(1);
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("Missing DATABASE_URL in environment or .env.local");
    process.exit(1);
  }

  if (mode === "seed" && (process.env.APP_MODE || "demo") !== "demo") {
    console.error("Refusing to run demo seed when APP_MODE !== demo");
    process.exit(1);
  }

  const client = new Client({ connectionString: databaseUrl });
  await client.connect();

  try {
    if (mode === "migrate") {
      const migrationsDir = path.resolve(process.cwd(), "supabase/migrations");
      const files = fs
        .readdirSync(migrationsDir)
        .filter((f) => f.endsWith(".sql"))
        .sort();

      for (const file of files) {
        const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
        console.log(`Applying migration: ${file}...`);
        await client.query(sql);
      }
      console.log("All migrations applied successfully.");
    } else {
      const seedFile = path.resolve(process.cwd(), "supabase/seed.sql");
      const sql = fs.readFileSync(seedFile, "utf8");
      console.log("Applying demo seed.sql...");
      await client.query(sql);
      console.log("Demo seed applied successfully.");
    }
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("DB apply failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});

