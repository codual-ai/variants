const fs = require("node:fs");
const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");
const { FileStore } = require("metro-cache");

const SCREEN = path.join(__dirname, "screen");
const STUBS = path.join(__dirname, "stubs");
const ROUTES = path.join(__dirname, "generated", "routes.json");
const FAKE = path.join(__dirname, "fake.js");

const config = getDefaultConfig(__dirname);
// Keep Metro's cache inside the harness, so removing the harness removes everything it made.
config.cacheStores = [new FileStore({ root: path.join(__dirname, ".metro-cache") })];
// A job's files must not change how the harness compiles, so Babel reads only the harness's own config.
config.transformer.enableBabelRCLookup = false;

// The host rewrites routes.json for each job; reread it only when it changes.
let routes = { aliases: {}, packages: {} };
let routesVersion = 0;
function currentRoutes() {
  const version = fs.statSync(ROUTES).mtimeMs;
  if (version !== routesVersion) {
    routes = JSON.parse(fs.readFileSync(ROUTES, "utf8"));
    routesVersion = version;
  }
  return routes;
}

const isScreenCode = (file) => file.startsWith(SCREEN + path.sep) || file.startsWith(STUBS + path.sep);

config.resolver.resolveRequest = (context, name, platform) => {
  if (name === "variance-harness/fake") return { type: "sourceFile", filePath: FAKE };
  if (isScreenCode(context.originModulePath)) {
    const { aliases, packages } = currentRoutes();
    if (packages[name]) return { type: "sourceFile", filePath: path.join(STUBS, packages[name]) };
    const prefix = Object.keys(aliases)
      .filter((alias) => name.startsWith(alias))
      .sort((a, b) => b.length - a.length)[0];
    if (prefix !== undefined) {
      const target = path.join(SCREEN, aliases[prefix], name.slice(prefix.length));
      return context.resolveRequest(context, target, platform);
    }
  }
  return context.resolveRequest(context, name, platform);
};

module.exports = config;
