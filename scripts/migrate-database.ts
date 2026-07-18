import "dotenv/config";
import { loadConfig } from "../src/bootstrap/config.js";
import { Database } from "../src/infrastructure/database/Database.js";
import { AppLogger } from "../src/infrastructure/logging/AppLogger.js";

const database = new Database(
  loadConfig(),
  new AppLogger({ service: "database-migration" }),
);

try {
  await database.connect();
  console.log("DATABASE_MIGRATIONS_OK");
} finally {
  await database.close();
}
