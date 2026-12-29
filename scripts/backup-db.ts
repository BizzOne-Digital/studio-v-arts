// Read-only backup: exports every collection of the database in .env.local to one JSON-lines file each (EJSON, so dates and ids restore exactly).
// It never writes to the database. The folder contains customer data and admin password hashes: keep it private and never commit it.
// Usage: npx tsx --env-file=.env.local scripts/backup-db.ts "<output folder>"
import fs from "node:fs";
import path from "node:path";
import { MongoClient } from "mongodb";
import { EJSON } from "bson";

async function main() {
  const out = process.argv[2];
  const uri = process.env.MONGODB_URI || process.env.DATABASE_URL;
  if (!out) throw new Error("Pass the output folder as the first argument.");
  if (!uri) throw new Error("Set MONGODB_URI in .env.local.");
  fs.mkdirSync(out, { recursive: true });
  const client = new MongoClient(uri);
  await client.connect();
  const db = client.db(process.env.MONGODB_DB || "studio_v");
  const summary: Record<string, number> = {};
  for (const { name } of await db.listCollections({}, { nameOnly: true }).toArray()) {
    if (name.startsWith("system.")) continue;
    const ws = fs.createWriteStream(path.join(out, `${name}.jsonl`));
    let n = 0;
    for await (const doc of db.collection(name).find({})) { ws.write(EJSON.stringify(doc, { relaxed: false }) + "\n"); n++; }
    await new Promise<void>((r) => ws.end(r));
    summary[name] = n;
  }
  fs.writeFileSync(path.join(out, "_summary.json"), JSON.stringify({ database: db.databaseName, takenAt: new Date().toISOString(), documents: summary }, null, 2));
  console.log(`Backup of "${db.databaseName}" written to ${out}`);
  console.log(summary);
  await client.close();
}
main().catch((e) => { console.error(e.message); process.exit(1); });
