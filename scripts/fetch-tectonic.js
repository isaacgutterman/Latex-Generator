const fs = require("fs");
const path = require("path");
const https = require("https");
const { execFileSync } = require("child_process");

const dir = path.join(__dirname, "..", "editor", "vendor", "tectonic");
const dest = path.join(dir, "tectonic");
const archive = path.join(dir, "tectonic-linux.tar.gz");
const url = "https://github.com/tectonic-typesetting/tectonic/releases/download/tectonic%400.17.0/tectonic-0.17.0-x86_64-unknown-linux-musl.tar.gz";

if (!process.env.VERCEL && fs.existsSync(dest) && fs.statSync(dest).size > 1000000) {
  console.log("tectonic already present");
  process.exit(0);
}

function download(from, redirects) {
  return new Promise((resolve, reject) => {
    https.get(from, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        if (redirects > 5) {
          reject(new Error("too many redirects"));
          return;
        }
        resolve(download(res.headers.location, redirects + 1));
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error("download failed: " + res.statusCode));
        return;
      }
      const out = fs.createWriteStream(archive);
      res.pipe(out);
      out.on("finish", () => out.close(() => resolve()));
      out.on("error", reject);
    }).on("error", reject);
  });
}

download(url, 0).then(() => {
  execFileSync("tar", ["-xzf", "tectonic-linux.tar.gz"], { cwd: dir });
  fs.chmodSync(dest, 0o755);
  fs.unlinkSync(archive);
  console.log("fetched tectonic", fs.statSync(dest).size);
}).catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
