import { createApp, VERSION } from "./app";
import { openDb } from "./db";

const port = Number(process.env.PORT ?? 3010);
const databasePath = process.env.DATABASE_PATH ?? "data/gezy-academy.db";
const adminPassword = process.env.GEZY_ACADEMY_ADMIN_PASSWORD ?? "";

const db = openDb(databasePath);
const uploadDir =
  process.env.UPLOAD_DIR ??
  (databasePath === ":memory:" ? "data/uploads/payment-proofs" : `${databasePath.replace(/\/[^/]*$/, "")}/uploads/payment-proofs`);
const app = createApp({ db, adminPassword, publicDir: `${import.meta.dir}/../public`, uploadDir });

app.listen(port);
console.log(`Gezy Academy v${VERSION} berjalan di http://localhost:${port}`);
console.log(`Database: ${databasePath}`);
if (!adminPassword) {
  console.log("Peringatan: GEZY_ACADEMY_ADMIN_PASSWORD belum diatur, panel admin tertutup.");
}
