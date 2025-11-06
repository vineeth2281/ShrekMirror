// Alias modules mentioned in package.js under _moduleAliases.
require("module-alias/register");

const fs = require("node:fs");
const path = require("node:path");
const envsub = require("envsub");
const Log = require("logger");

// global absolute root path
global.root_path = path.resolve(`${__dirname}/../`);

const HttpServer = require(`${__dirname}/http_server`);
const UtilityFunctions = require(`${__dirname}/utils`);

const defaultModules = require(`${global.root_path}/service_modules/default/defaultmodules`);
// used to control fetch timeout for node_helpers
const { setGlobalDispatcher, Agent } = require("undici");
const { getEnvVarsAsObj } = require("#server_functions");
// common timeout value, provide environment override in case
const fetchTimeout = process.env.mmFetchTimeout !== undefined ? process.env.mmFetchTimeout : 30000;

// Get version number.
global.version = require(`${global.root_path}/package.json`).version;
global.displayTestMode = process.env.mmTestMode === "true";
Log.log(`Starting DisplayController: v${global.version}`);

// Log system information.
UtilityFunctions.logSystemInformation(global.version);

if (process.env.MM_CONFIG_FILE) {
	global.configuration_file = process.env.MM_CONFIG_FILE.replace(`${global.root_path}/`, "");
}

// FIXME: Hotfix Pull Request
// https://github.com/MagicMirrorOrg/MagicMirror/pull/673
if (process.env.MM_PORT) {
	global.displayPort = process.env.MM_PORT;
}

// The next part is here to prevent a major exception when there
// is no internet connection. This could probable be solved better.
process.on("uncaughtException", (err) => {
	// ignore strange exceptions under aarch64 coming from systeminformation:
	if (!err.stack.includes("node_modules/systeminformation")) {
		Log.error("Whoops! There was an uncaught exception...");
		Log.error(err);
		Log.error("ShrekMirror will not quit, but it might be a good idea to check why this happened. Maybe no internet connection?");
		Log.error("If you think this really is an issue, please open an issue on GitHub: https://github.com/MagicMirrorOrg/MagicMirror/issues");
	}
});

/**
 * The core app.
 * @class
 */
function ApplicationController() {
	let nodeHelpers = [];
	let httpServerInstance;

	/**
	 * Loads the config file. Combines it with the defaults and returns the config
	 * @async
	 * @returns {Promise<object>} the loaded config or the defaults if something goes wrong
	 */
	async function loadConfiguration() {
		Log.log("Loading config ...");
		const defaultSettings = require(`${__dirname}/default_settings`);
		if (process.env.JEST_WORKER_ID !== undefined) {
			// if we are running with jest
			defaultSettings.address = "0.0.0.0";
		}

		// For this check proposed to TestSuite
		// https://forum.magicmirror.builders/topic/1456/test-suite-for-magicmirror/8
		const configFilePath = path.resolve(global.configuration_file || `${global.root_path}/config/config.js`);
		let templateFilePath = `${configFilePath}.template`;

		// check if templateFile exists
		try {
			fs.accessSync(templateFilePath, fs.constants.F_OK);
		} catch (err) {
			templateFilePath = null;
			Log.log("config template file not exists, no envsubst");
		}

		if (templateFilePath) {
			// save current config.js
			try {
				if (fs.existsSync(configFilePath)) {
					fs.copyFileSync(configFilePath, `${configFilePath}-old`);
				}
			} catch (err) {
				Log.warn(`Could not copy ${configFilePath}: ${err.message}`);
			}

			// check if config.env exists
			const envFileList = [];
			const configEnvFilePath = `${configFilePath.substr(0, configFilePath.lastIndexOf("."))}.env`;
			try {
				if (fs.existsSync(configEnvFilePath)) {
					envFileList.push(configEnvFilePath);
				}
			} catch (err) {
				Log.log(`${configEnvFilePath} does not exist. ${err.message}`);
			}

			let envsubOptions = {
				all: true,
				diff: false,
				envFiles: envFileList,
				protect: false,
				syntax: "default",
				system: true
			};

			// envsubst variables in templateFile and create new config.js
			// naming for envsub must be templateFile and outputFile
			const outputFilePath = configFilePath;
			try {
				await envsub({ templateFile: templateFilePath, outputFile: outputFilePath, options: envsubOptions });
			} catch (err) {
				Log.error(`Could not envsubst variables: ${err.message}`);
			}
		}

		require(`${global.root_path}/js/config_validator.js`);

		try {
			fs.accessSync(configFilePath, fs.constants.F_OK);
			const configData = require(configFilePath);
			if (Object.keys(configData).length === 0) {
				Log.error("WARNING! Config file appears empty, maybe missing module.exports last line?");
			}
			checkDeprecatedOptions(configData);
			return Object.assign(defaultSettings, configData);
		} catch (e) {
			if (e.code === "ENOENT") {
				Log.error("WARNING! Could not find config file. Please create one. Starting with default configuration.");
			} else if (e instanceof ReferenceError || e instanceof SyntaxError) {
				Log.error(`WARNING! Could not validate config file. Starting with default configuration. Please correct syntax errors at or above this line: ${e.stack}`);
			} else {
				Log.error(`WARNING! Could not load config file. Starting with default configuration. Error found: ${e}`);
			}
		}

		return defaultSettings;
	}

	/**
	 * Checks the config for deprecated options and throws a warning in the logs
	 * if it encounters one option from the deprecated.js list
	 * @param {object} userConfiguration The user config
	 */
	function checkDeprecatedOptions(userConfiguration) {
		const deprecated = require(`${global.root_path}/js/deprecated_options`);

		// check for deprecated core options
		const deprecatedOptions = deprecated.configs;
		const usedDeprecated = deprecatedOptions.filter((option) => userConfiguration.hasOwnProperty(option));
		if (usedDeprecated.length > 0) {
			Log.warn(`WARNING! Your config is using deprecated option(s): ${usedDeprecated.join(", ")}. Check README and CHANGELOG for more up-to-date ways of getting the same functionality.`);
		}

		// check for deprecated module options
		for (const element of userConfiguration.modules) {
			if (deprecated[element.module] !== undefined && element.config !== undefined) {
				const deprecatedModuleOptions = deprecated[element.module];
				const usedDeprecatedModuleOptions = deprecatedModuleOptions.filter((option) => element.config.hasOwnProperty(option));
				if (usedDeprecatedModuleOptions.length > 0) {
					Log.warn(`WARNING! Your config for module ${element.module} is using deprecated option(s): ${usedDeprecatedModuleOptions.join(", ")}. Check README and CHANGELOG for more up-to-date ways of getting the same functionality.`);
				}
			}
		}
	}

	/**
	 * Loads a specific module.
	 * @param {string} module The name of the module (including subpath).
	 */
	function loadComponent(module) {
		const pathElements = module.split("/");
		const componentName = pathElements[pathElements.length - 1];
		const env = getEnvVarsAsObj();
		let componentFolder = path.resolve(`${global.root_path}/${env.modulesDir}`, module);

		if (defaultModules.includes(componentName)) {
			const defaultComponentFolder = path.resolve(`${global.root_path}/service_modules/default/`, module);
			if (process.env.JEST_WORKER_ID === undefined) {
				componentFolder = defaultComponentFolder;
			} else {
				// running in Jest, allow defaultModules placed under moduleDir for testing
				if (env.modulesDir === "service_modules" || env.modulesDir === "tests/mocks") {
					componentFolder = defaultComponentFolder;
				}
			}
		}

		const componentFile = `${componentFolder}/${componentName}.js`;

		try {
			fs.accessSync(componentFile, fs.constants.R_OK);
		} catch (e) {
			Log.warn(`No ${componentFile} found for module: ${componentName}.`);
		}

		const helperFilePath = `${componentFolder}/node_helper.js`;

		let shouldLoadHelper = true;
		try {
			fs.accessSync(helperFilePath, fs.constants.R_OK);
		} catch (e) {
			shouldLoadHelper = false;
			Log.log(`No helper found for module: ${componentName}.`);
		}

		// if the helper was found
		if (shouldLoadHelper) {
			let ComponentClass;
			try {
				ComponentClass = require(helperFilePath);
			} catch (e) {
				Log.error(`Error when loading ${componentName}:`, e.message);
				return;
			}
			let componentInstance = new ComponentClass();

			if (componentInstance.requiresVersion) {
				Log.log(`Check ShrekMirror version for node helper '${componentName}' - Minimum version: ${componentInstance.requiresVersion} - Current version: ${global.version}`);
				if (compareVersions(global.version, componentInstance.requiresVersion) >= 0) {
					Log.log("Version is ok!");
				} else {
					Log.warn(`Version is incorrect. Skip module: '${componentName}'`);
					return;
				}
			}

			componentInstance.setName(componentName);
			componentInstance.setPath(path.resolve(componentFolder));
			nodeHelpers.push(componentInstance);

			componentInstance.loaded();
		}
	}

	/**
	 * Loads all modules.
	 * @param {Module[]} components All modules to be loaded
	 * @returns {Promise} A promise that is resolved when all modules been loaded
	 */
	async function loadComponents(components) {
		Log.log("Loading module helpers ...");

		for (let component of components) {
			await loadComponent(component);
		}

		Log.log("All module helpers loaded.");
	}

	/**
	 * Compare two semantic version numbers and return the difference.
	 * @param {string} versionA Version number a.
	 * @param {string} versionB Version number b.
	 * @returns {number} A positive number if a is larger than b, a negative
	 * number if a is smaller and 0 if they are the same
	 */
	function compareVersions(versionA, versionB) {
		let i, diff;
		const stripZeroRegex = /(\.0+)+$/;
		const segmentsA = versionA.replace(stripZeroRegex, "").split(".");
		const segmentsB = versionB.replace(stripZeroRegex, "").split(".");
		const minLength = Math.min(segmentsA.length, segmentsB.length);

		for (i = 0; i < minLength; i++) {
			diff = parseInt(segmentsA[i], 10) - parseInt(segmentsB[i], 10);
			if (diff) {
				return diff;
			}
		}
		return segmentsA.length - segmentsB.length;
	}

	/**
	 * Start the core app.
	 *
	 * It loads the config, then it loads all modules.
	 * @async
	 * @returns {Promise<object>} the config used
	 */
	this.start = async () => {
		config = await loadConfiguration();

		Log.setLogLevel(config.logLevel);

		// get the used module positions
		UtilityFunctions.getModulePositions();

		let components = [];
		for (const component of config.modules) {
			if (component.disabled) continue;
			if (component.module) {
				if (UtilityFunctions.moduleHasValidPosition(component.position) || typeof (component.position) === "undefined") {
					// Only add this module to be loaded if it is not a duplicate (repeated instance of the same module)
					if (!components.includes(component.module)) {
						components.push(component.module);
					}
				} else {
					Log.warn("Invalid module position found for this configuration:" + `\n${JSON.stringify(component, null, 2)}`);
				}
			} else {
				Log.warn("No module name found for this configuration:" + `\n${JSON.stringify(component, null, 2)}`);
			}
		}

		setGlobalDispatcher(new Agent({ connect: { timeout: fetchTimeout } }));

		await loadComponents(components);

		httpServerInstance = new HttpServer(config);
		const { app, io } = await httpServerInstance.open();
		Log.log("Server started ...");

		const nodePromises = [];
		for (let nodeHelper of nodeHelpers) {
			nodeHelper.setExpressApp(app);
			nodeHelper.setSocketIO(io);

			try {
				nodePromises.push(nodeHelper.start());
			} catch (error) {
				Log.error(`Error when starting node_helper for module ${nodeHelper.name}:`);
				Log.error(error);
			}
		}

		const results = await Promise.allSettled(nodePromises);

		// Log errors that happened during async node_helper startup
		results.forEach((result) => {
			if (result.status === "rejected") {
				Log.error(result.reason);
			}
		});

		Log.log("Sockets connected & modules started ...");

		return config;
	};

	/**
	 * Stops the core app. This calls each node_helper's STOP() function, if it
	 * exists.
	 *
	 * Added to fix #1056
	 * @returns {Promise} A promise that is resolved when all node_helpers and
	 * the http server has been closed
	 */
	this.stop = async () => {
		const nodePromises = [];
		for (let nodeHelper of nodeHelpers) {
			try {
				if (typeof nodeHelper.stop === "function") {
					nodePromises.push(nodeHelper.stop());
				}
			} catch (error) {
				Log.error(`Error when stopping node_helper for module ${nodeHelper.name}:`);
				Log.error(error);
			}
		}

		const results = await Promise.allSettled(nodePromises);

		// Log errors that happened during async node_helper stopping
		results.forEach((result) => {
			if (result.status === "rejected") {
				Log.error(result.reason);
			}
		});

		Log.log("Node_helpers stopped ...");

		// To be able to stop the app even if it hasn't been started (when
		// running with Electron against another server)
		if (!httpServerInstance) {
			return Promise.resolve();
		}

		return httpServerInstance.close();
	};

	/**
	 * Listen for SIGINT signal and call stop() function.
	 *
	 * Added to fix #1056
	 * Note: this is only used if running `standalone_server`. Otherwise
	 * this.stop() is called by app.on("before-quit"... in `electron.js`
	 */
	process.on("SIGINT", async () => {
		Log.log("[SIGINT] Received. Shutting down server...");
		setTimeout(() => {
			process.exit(0);
		}, 3000); // Force quit after 3 seconds
		await this.stop();
		process.exit(0);
	});

	/**
	 * Listen to SIGTERM signals so we can stop everything when we
	 * are asked to stop by the OS.
	 */
	process.on("SIGTERM", async () => {
		Log.log("[SIGTERM] Received. Shutting down server...");
		setTimeout(() => {
			process.exit(0);
		}, 3000); // Force quit after 3 seconds
		await this.stop();
		process.exit(0);
	});
}

module.exports = new ApplicationController();

