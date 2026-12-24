"use strict";
const { check, done } = require("./check.js").suite();
const { stamp } = require("../tools/stamp.js");
const html = require("fs").readFileSync(require("path").join(__dirname, "../index.html"), "utf8");

check("index.html asks for the newest files (if not, run: npm run stamp)", /\?v=[0-9a-f]{8}"/.test(html) && stamp(html) === html);
done();
