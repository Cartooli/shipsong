/* `npm start`: serve the sample picture in core/render on your own computer. */
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("./render/", import.meta.url));
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8" };
const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT || 3000);

const server = http.createServer(async (req, res) => {
  const send = (status, type, body = "") => {
    res.writeHead(status, { "Content-Type": type, "X-Content-Type-Options": "nosniff" });
    res.end(body);
  };
  try {
    let path = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (path.endsWith("/")) path += "index.html";
    const file = join(root, path);
    const type = types[extname(file)];
    if (!file.startsWith(root) || !type || file.split(sep).some(part => part.startsWith("."))) return send(404, "text/plain", "Not found\n");
    send(200, type, await readFile(file));
  } catch {
    send(404, "text/plain", "Not found\n");
  }
});

server.listen(port, host, () => console.log(`Shipsong sample: http://${host}:${server.address().port}/`));
