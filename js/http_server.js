const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const path = require("node:path");
const express = require("express");
const ipfilter = require("express-ipfilter").IpFilter;
const helmet = require("helmet");
const socketio = require("socket.io");
const Log = require("logger");
const { cors, getConfig, getHtml, getVersion, getStartup, getEnvVars } = require("#server_functions");

const vendorLibraries = require(`${__dirname}/vendor_libraries`);

/**
 * Server
 * @param {object} configuration The DisplayController config
 * @class
 */
function HttpServer(configuration) {
	const expressApp = express();
	const serverPort = process.env.MM_PORT || configuration.port;
	const activeSockets = new Set();
	let httpServer = null;

	/**
	 * Opens the server for incoming connections
	 * @returns {Promise} A promise that is resolved when the server listens to connections
	 */
	this.open = () => {
		return new Promise((resolve) => {
			if (configuration.useHttps) {
				const sslOptions = {
					key: fs.readFileSync(configuration.httpsPrivateKey),
					cert: fs.readFileSync(configuration.httpsCertificate)
				};
				httpServer = https.Server(sslOptions, expressApp);
			} else {
				httpServer = http.Server(expressApp);
			}
			const socketIO = socketio(httpServer, {
				cors: {
					origin: /.*$/,
					credentials: true
				},
				allowEIO3: true,
				pingInterval: 120000, // server → client ping every 2 mins
				pingTimeout: 120000 // wait up to 2 mins for client pong
			});

			httpServer.on("connection", (socket) => {
				activeSockets.add(socket);
				socket.on("close", () => {
					activeSockets.delete(socket);
				});
			});

			Log.log(`Starting server on port ${serverPort} ... `);

			// Add explicit error handling BEFORE calling listen so we can give user-friendly feedback
			httpServer.once("error", (err) => {
				if (err && err.code === "EADDRINUSE") {
					const bindAddress = configuration.address || "localhost";
					const portInUseMessage = [
						"",
						"────────────────────────────────────────────────────────────────",
						` PORT IN USE: ${bindAddress}:${serverPort}`,
						"",
						" Another process (most likely another ShrekMirror instance)",
						" is already using this port.",
						"",
						" Stop the other process (free the port) or use a different port.",
						"────────────────────────────────────────────────────────────────"
					].join("\n");
					Log.error(portInUseMessage);
					return;
				}

				Log.error("Failed to start server:", err);
			});

			httpServer.listen(serverPort, configuration.address || "localhost");

			if (configuration.ipWhitelist instanceof Array && configuration.ipWhitelist.length === 0) {
				Log.warn("You're using a full whitelist configuration to allow for all IPs");
			}

			expressApp.use((req, res, next) => {
				ipfilter(configuration.ipWhitelist, { mode: configuration.ipWhitelist.length === 0 ? "deny" : "allow", log: false })(req, res, (err) => {
					if (err === undefined) {
						res.header("Access-Control-Allow-Origin", "*");
						return next();
					}
					Log.log(err.message);
					res.status(403).send("This device is not allowed to access your mirror. <br> Please check your config.js or config.js.sample to change this.");
				});
			});

			expressApp.use(helmet(configuration.httpHeaders));
			expressApp.use("/js", express.static(__dirname));

			let staticDirectories = ["/config", "/css", "/service_modules", "/node_modules/animate.css", "/node_modules/@fontsource", "/node_modules/@fortawesome", "/translations", "/tests/configs", "/tests/mocks"];
			for (const [key, value] of Object.entries(vendorLibraries)) {
				const dirArray = value.split("/");
				if (dirArray[0] === "node_modules") staticDirectories.push(`/${dirArray[0]}/${dirArray[1]}`);
			}
			const uniqueDirectories = [...new Set(staticDirectories)];
			for (const directory of uniqueDirectories) {
				expressApp.use(directory, express.static(path.resolve(global.root_path + directory)));
			}

			expressApp.get("/cors", async (req, res) => await cors(req, res));

			expressApp.get("/version", (req, res) => getVersion(req, res));

			expressApp.get("/config", (req, res) => getConfig(req, res));

			expressApp.get("/startup", (req, res) => getStartup(req, res));

			expressApp.get("/env", (req, res) => getEnvVars(req, res));

			expressApp.get("/", (req, res) => getHtml(req, res));

			httpServer.on("listening", () => {
				resolve({
					app: expressApp,
					io: socketIO
				});
			});
		});
	};

	/**
	 * Closes the server and destroys all lingering connections to it.
	 * @returns {Promise} A promise that resolves when server has successfully shut down
	 */
	this.close = () => {
		return new Promise((resolve) => {
			for (const socket of activeSockets.values()) {
				socket.destroy();
			}
			httpServer.close(resolve);
		});
	};
}

module.exports = HttpServer;

