// Convierte las rutas absolutas del export estático (/out) en relativas, para poder
// servir el sitio desde cualquier subcarpeta (vista previa, hosting estático).
import { readdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { join, extname } from "node:path";

const root = "out";
const dirs = ["_next", "products", "brand", "videos", "sequences"];
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));

for (const file of walk(root)) {
  const ext = extname(file);
  if (![".html", ".js", ".css", ".txt"].includes(ext)) continue;
  let s = readFileSync(file, "utf8");
  const before = s;
  if (ext === ".css") s = s.replaceAll("url(/_next/static/media/", "url(../media/");
  for (const d of dirs) {
    for (const q of ['"', "'", "`", "("]) s = s.replaceAll(`${q}/${d}/`, `${q}./${d}/`);
  }
  if (s !== before) writeFileSync(file, s);
}
console.log("rutas relativas listas en /out");
