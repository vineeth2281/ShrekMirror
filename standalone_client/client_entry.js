"use strict";

// Use separate scope to prevent global scope pollution
(() => {
	const clientConfiguration = {};

	/**
	 * Helper function to get server address/hostname from either the commandline or env
	 */
	function fetchServerAddress() {

		/**
		 * Get command line parameters
		 * Assumes that a cmdline parameter is defined with `--key [value]`
		 * @param {string} parameterKey key to look for at the command line
		 * @param {string} defaultValue value if no key is given at the command line
		 * @returns {string} the value of the parameter
		 */
		function getCommandLineParameter(parameterKey, defaultValue = undefined) {
			const parameterIndex = process.argv.indexOf(`--${parameterKey}`);
			const parameterValue = parameterIndex > -1 ? process.argv[parameterIndex + 1] : undefined;
			return parameterValue !== undefined ? String(parameterValue) : defaultValue;
		}

		// Prefer command line arguments over environment variables
		["address", "port"].forEach((key) => {
			clientConfiguration[key] = getCommandLineParameter(key, process.env[key.toUpperCase()]);
		});

		// determine if "--use-tls"-flag was provided
		clientConfiguration.tls = process.argv.indexOf("--use-tls") > 0;
	}

	/**
	 * Gets the config from the specified server url
	 * @param {string} serverUrl location where the server is running.
	 * @returns {Promise} the config
	 */
	function fetchServerConfiguration(serverUrl) {
		// Return new pending promise
		return new Promise((resolve, reject) => {
			// Select http or https module, depending on requested url
			const httpModule = serverUrl.startsWith("https") ? require("node:https") : require("node:http");
			const httpRequest = httpModule.get(serverUrl, (response) => {
				let configurationData = "";

				// Gather incoming data
				response.on("data", (chunk) => {
					configurationData += chunk;
				});
				// Resolve promise at the end of the HTTP/HTTPS stream
				response.on("end", () => {
					resolve(JSON.parse(configurationData));
				});
			});

			httpRequest.on("error", (error) => {
				reject(new Error(`Unable to read config from server (${serverUrl} (${error.message}`));
			});
		});
	}

	/**
	 * Print a message to the console in case of errors
	 * @param {string} errorMessage error message to print
	 * @param {number} exitCode error code for the exit call
	 */
	function handleError(errorMessage, exitCode = 1) {
		if (errorMessage !== undefined && typeof errorMessage === "string") {
			console.log(errorMessage);
		} else {
			console.log("Usage: 'node standalone_client --address 192.168.1.10 --port 8080 [--use-tls]'");
		}
		process.exit(exitCode);
	}

	fetchServerAddress();

	(clientConfiguration.address && clientConfiguration.port) || handleError();
	const protocolPrefix = clientConfiguration.tls ? "https://" : "http://";

	// Only start the client if a non-local server was provided
	if (["localhost", "127.0.0.1", "::1", "::ffff:127.0.0.1", undefined].indexOf(clientConfiguration.address) === -1) {
		fetchServerConfiguration(`${protocolPrefix}${clientConfiguration.address}:${clientConfiguration.port}/config/`)
			.then((serverConfig) => {
				// check environment for DISPLAY or WAYLAND_DISPLAY
				const electronParameters = ["js/electron.js"];
				if (process.env.WAYLAND_DISPLAY) {
					console.log(`Client: Using WAYLAND_DISPLAY=${process.env.WAYLAND_DISPLAY}`);
					electronParameters.push("--enable-features=UseOzonePlatform");
					electronParameters.push("--ozone-platform=wayland");
				} else if (process.env.DISPLAY) {
					console.log(`Client: Using DISPLAY=${process.env.DISPLAY}`);
				} else {
					handleError("Error: Requires environment variable WAYLAND_DISPLAY or DISPLAY, none is provided.");
				}
				// Pass along the server config via an environment variable
				const environmentVariables = Object.create(process.env);
				environmentVariables.standalone_client = true; // set to pass to electron.js
				const spawnOptions = { env: environmentVariables };
				serverConfig.address = clientConfiguration.address;
				serverConfig.port = clientConfiguration.port;
				serverConfig.tls = clientConfiguration.tls;
				environmentVariables.config = JSON.stringify(serverConfig);

				// Spawn electron application
				const electron = require("electron");
				const childProcess = require("node:child_process").spawn(electron, electronParameters, spawnOptions);

				// Pipe all child process output to current stdout
				childProcess.stdout.on("data", (buffer) => {
					process.stdout.write(`Client: ${buffer}`);
				});

				// Pipe all child process errors to current stderr
				childProcess.stderr.on("data", (buffer) => {
					process.stderr.write(`Client: ${buffer}`);
				});

				childProcess.on("error", (error) => {
					process.stdout.write(`Client: ${error}`);
				});

				childProcess.on("close", (exitCode) => {
					if (exitCode !== 0) {
						console.log(`There something wrong. The standalone_client is not running code ${exitCode}`);
					}
				});
			})
			.catch((errorReason) => {
				handleError(`Unable to connect to server: (${errorReason})`);
			});
	} else {
		handleError();
	}
})();

