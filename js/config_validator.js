const path = require("node:path");
const fs = require("node:fs");
const { styleText } = require("node:util");
const Ajv = require("ajv");
const globals = require("globals");
const { Linter } = require("eslint");

const rootPath = path.resolve(`${__dirname}/../`);
const Log = require(`${rootPath}/js/logger.js`);
const UtilityFunctions = require(`${rootPath}/js/utils.js`);

const linter = new Linter({ configType: "flat" });
const ajv = new Ajv();

/**
 * Returns a string with path of configuration file.
 * Check if set by environment variable MM_CONFIG_FILE
 * @returns {string} path and filename of the config file
 */
function getConfigFilePath() {
	// FIXME: This function should be in core. Do you want refactor me ;) ?, be good!
	return path.resolve(process.env.MM_CONFIG_FILE || `${rootPath}/config/config.js`);
}

/**
 * Checks the config file using eslint.
 */
function validateConfigFile() {
	const configFilePath = getConfigFilePath();

	// Check if file is present
	if (fs.existsSync(configFilePath) === false) {
		throw new Error(`File not found: ${configFilePath}\nNo config file present!`);
	}

	// Check permission
	try {
		fs.accessSync(configFilePath, fs.constants.F_OK);
	} catch (error) {
		throw new Error(`${error}\nNo permission to access config file!`);
	}

	// Validate syntax of the configuration file.
	Log.info(`Checking config file ${configFilePath} ...`);

	// I'm not sure if all ever is utf-8
	const configFileContent = fs.readFileSync(configFilePath, "utf-8");

	const errors = linter.verify(
		configFileContent,
		{
			languageOptions: {
				ecmaVersion: "latest",
				globals: {
					...globals.node
				}
			},
			rules: { "no-undef": "error" }
		},
		configFilePath
	);

	if (errors.length === 0) {
		Log.info(styleText("green", "Your configuration file doesn't contain syntax errors :)"));
		validateComponentPositions(configFilePath);
	} else {
		let errorMessage = "Your configuration file contains syntax errors :(";

		for (const error of errors) {
			errorMessage += `\nLine ${error.line} column ${error.column}: ${error.message}`;
		}
		throw new Error(errorMessage);
	}
}

/**
 *
 * @param {string} configFilePath - The path and filename of the configuration file to validate.
 */
function validateComponentPositions(configFilePath) {
	Log.info("Checking modules structure configuration ...");

	const positionList = UtilityFunctions.getModulePositions();

	// Make Ajv schema configuration of modules config
	// Only scan "module" and "position"
	const schema = {
		type: "object",
		properties: {
			modules: {
				type: "array",
				items: {
					type: "object",
					properties: {
						module: {
							type: "string"
						},
						position: {
							type: "string",
							enum: positionList
						}
					},
					required: ["module"]
				}
			}
		}
	};

	// Scan all modules
	const validate = ajv.compile(schema);
	const configData = require(configFilePath);

	const isValid = validate(configData);
	if (isValid) {
		Log.info(styleText("green", "Your modules structure configuration doesn't contain errors :)"));
	} else {
		const componentIndex = validate.errors[0].instancePath.split("/")[2];
		const positionPath = validate.errors[0].instancePath.split("/")[3];
		let errorMessage = "This module configuration contains errors:";
		errorMessage += `\n${JSON.stringify(configData.modules[componentIndex], null, 2)}`;
		if (positionPath) {
			errorMessage += `\n${positionPath}: ${validate.errors[0].message}`;
			errorMessage += `\n${JSON.stringify(validate.errors[0].params.allowedValues, null, 2).slice(1, -1)}`;
		} else {
			errorMessage += validate.errors[0].message;
		}
		Log.error(errorMessage);
	}
}

try {
	validateConfigFile();
} catch (error) {
	Log.error(error.message);
	process.exit(1);
}

