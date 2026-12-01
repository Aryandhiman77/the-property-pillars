const path = require("node:path");
const fs = require("node:fs");
const {parseEnv} = require("node:util");

const rootEnvFile = path.join(__dirname, ".env");
const rootEnvironment = fs.existsSync(rootEnvFile) ? parseEnv(fs.readFileSync(rootEnvFile, "utf8")) : {};
const apiNodeEnvironment = process.env.TPP_API_NODE_ENV || rootEnvironment.NODE_ENV || "production";

const apiDirectory = path.join(__dirname, "apps", "api");
const webDirectory = path.join(__dirname, "apps", "web");

const nodeInterpreter = process.env.TPP_NODE_BIN || process.execPath;
const activeBuildFile = path.join(__dirname, ".deployment", "active-web-build");
const webBuild = process.env.NEXT_BUILD_DIR?.trim() ||
  (fs.existsSync(activeBuildFile) ? fs.readFileSync(activeBuildFile, "utf8").trim() : ".next");

module.exports = {
  apps: [
    {
      name: "propertypillars-api",
      cwd: apiDirectory,
      script: "dist/server.js",
      interpreter: nodeInterpreter,

      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      watch: false,
      restart_delay: 5000,
      max_memory_restart: "768M",

      env: {
        NODE_ENV: apiNodeEnvironment,
        API_HOST: "127.0.0.1",
        API_PORT: process.env.TPP_API_PORT || "4301",
      },
    },

    {
      name: "propertypillars-web",
      cwd: webDirectory,

      script: require.resolve("next/dist/bin/next", {
        paths: [webDirectory],
      }),

      args: ["start", "--hostname", "127.0.0.1", "--port", process.env.TPP_WEB_PORT || "3301"],

      interpreter: nodeInterpreter,

      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      watch: false,
      restart_delay: 5000,
      max_memory_restart: "1024M",

      env: {
        NODE_ENV: "production",
        PORT: process.env.TPP_WEB_PORT || "3301",
        API_PROXY_TARGET: "http://127.0.0.1:" + (process.env.TPP_API_PORT || "4301"),
        NEXT_BUILD_DIR: webBuild,
      },
    },
  ],
};
