/* Marks index.html's links to its own files with a short code made from what's in them (app.js?v=1a2b3c4d).
   Browsers keep files for a while, so without it a new page could run with an old script it doesn't fit.
     npm run stamp     after changing any of the files; npm test says so if you forget */
"use strict";
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const LINK = /((?:src|href)=")([\w./-]+\.(?:js|css))(?:\?v=\w*)?"/g;

const code = (file) => require("crypto").createHash("sha256").update(fs.readFileSync(path.join(root, file), "utf8").replace(/\r/g, "")).digest("hex").slice(0, 8);
const stamp = (html) => html.replace(LINK, (all, before, file) => `${before}${file}?v=${code(file)}"`);

if (require.main === module) {
  const page = path.join(root, "index.html");
  fs.writeFileSync(page, stamp(fs.readFileSync(page, "utf8")));
  console.log("index.html is up to date.");
}
module.exports = { stamp };
