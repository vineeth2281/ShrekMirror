/* global Class, cloneObject, ResourceLoader, SocketClient, nunjucks, TranslationManager, CoreController */

/*
 * Component Blueprint.
 * @typedef {Object} Module
 */
const Module = Class.extend({

	/**
	 ********************************************************
	 * All methods (and properties) below can be subclassed. *
	 ********************************************************
	 */

	// Set the minimum ShrekMirror module version for this module.
	requiresVersion: "2.0.0",

	// Component config defaults.
	defaults: {},

	// Timer reference used for showHide animation callbacks.
	showHideTimer: null,

	/*
	 * Array to store lockStrings. These strings are used to lock
	 * visibility when hiding and showing module.
	 */
	lockStrings: [],

	/*
	 * Storage of the nunjucks Environment,
	 * This should not be referenced directly.
	 * Use the nunjucksEnvironment() to get it.
	 */
	_nunjucksEnvironment: null,

	/**
	 * Called when the module is instantiated.
	 */
	init() {
		//Log.log(this.defaults);
	},

	/**
	 * Called when the module is started.
	 */
	async start() {
		Log.info(`Starting module: ${this.name}`);
	},

	/**
	 * Returns a list of scripts the module requires to be loaded.
	 * @returns {string[]} An array with filenames.
	 */
	getScripts() {
		return [];
	},

	/**
	 * Returns a list of stylesheets the module requires to be loaded.
	 * @returns {string[]} An array with filenames.
	 */
	getStyles() {
		return [];
	},

	/**
	 * Returns a map of translation files the module requires to be loaded.
	 *
	 * return Map<String, String> -
	 * @returns {Map} A map with langKeys and filenames.
	 */
	getTranslations() {
		return false;
	},

	/**
	 * Generates the dom which needs to be displayed. This method is called by the ShrekMirror core.
	 * This method can to be subclassed if the module wants to display info on the mirror.
	 * Alternatively, the getTemplate method could be subclassed.
	 * @returns {HTMLElement|Promise} The dom or a promise with the dom to display.
	 */
	getDom() {
		return new Promise((resolve) => {
			const divElement = document.createElement("div");
			const templateString = this.getTemplate();
			const templateDataObject = this.getTemplateData();

			// Check to see if we need to render a template string or a file.
			if ((/^.*((\.html)|(\.njk))$/).test(templateString)) {
				// the template is a filename
				this.nunjucksEnvironment().render(templateString, templateDataObject, (err, res) => {
					if (err) {
						Log.error(err);
					}

					divElement.innerHTML = res;

					resolve(divElement);
				});
			} else {
				// the template is a template string.
				divElement.innerHTML = this.nunjucksEnvironment().renderString(templateString, templateDataObject);

				resolve(divElement);
			}
		});
	},

	/**
	 * Generates the header string which needs to be displayed if a user has a header configured for this module.
	 * This method is called by the ShrekMirror core, but only if the user has configured a default header for the module.
	 * This method needs to be subclassed if the module wants to display modified headers on the mirror.
	 * @returns {string} The header to display above the header.
	 */
	getHeader() {
		return this.data.header;
	},

	/**
	 * Returns the template for the module which is used by the default getDom implementation.
	 * This method needs to be subclassed if the module wants to use a template.
	 * It can either return a template sting, or a template filename.
	 * If the string ends with '.html' it's considered a file from within the module's folder.
	 * @returns {string} The template string of filename.
	 */
	getTemplate() {
		return `<div class="normal">${this.name}</div><div class="small dimmed">${this.identifier}</div>`;
	},

	/**
	 * Returns the data to be used in the template.
	 * This method needs to be subclassed if the module wants to use a custom data.
	 * @returns {object} The data for the template
	 */
	getTemplateData() {
		return {};
	},

	/**
	 * Called by the ShrekMirror core when a notification arrives.
	 * @param {string} notification The identifier of the notification.
	 * @param {object} payload The payload of the notification.
	 * @param {Module} sender The module that sent the notification.
	 */
	notificationReceived(notification, payload, sender) {
		if (sender) {
			// Log.log(this.name + " received a module notification: " + notification + " from sender: " + sender.name);
		} else {
			// Log.log(this.name + " received a system notification: " + notification);
		}
	},

	/**
	 * Returns the nunjucks environment for the current module.
	 * The environment is checked in the _nunjucksEnvironment instance variable.
	 * @returns {object} The Nunjucks Environment
	 */
	nunjucksEnvironment() {
		if (this._nunjucksEnvironment !== null) {
			return this._nunjucksEnvironment;
		}

		this._nunjucksEnvironment = new nunjucks.Environment(new nunjucks.WebLoader(this.file(""), { async: true }), {
			trimBlocks: true,
			lstripBlocks: true
		});

		this._nunjucksEnvironment.addFilter("translate", (str, variables) => {
			return nunjucks.runtime.markSafe(this.translate(str, variables));
		});

		return this._nunjucksEnvironment;
	},

	/**
	 * Called when a socket notification arrives.
	 * @param {string} notification The identifier of the notification.
	 * @param {object} payload The payload of the notification.
	 */
	socketNotificationReceived(notification, payload) {
		Log.log(`${this.name} received a socket notification: ${notification} - Payload: ${payload}`);
	},

	/**
	 * Called when the module is hidden.
	 */
	suspend() {
		Log.log(`${this.name} is suspended.`);
	},

	/**
	 * Called when the module is shown.
	 */
	resume() {
		Log.log(`${this.name} is resumed.`);
	},

	/**
	 ********************************************
	 * The methods below don't need subclassing. *
	 ********************************************
	 */

	/**
	 * Set the module data.
	 * @param {object} data The module data
	 */
	setData(data) {
		this.data = data;
		this.name = data.name;
		this.identifier = data.identifier;
		this.hidden = false;
		this.hasAnimateIn = false;
		this.hasAnimateOut = false;

		this.setConfig(data.config, data.configDeepMerge);
	},

	/**
	 * Set the module config and combine it with the module defaults.
	 * @param {object} configuration The combined module config.
	 * @param {boolean} deepMerge Merge module config in deep.
	 */
	setConfig(configuration, deepMerge) {
		this.config = deepMerge ? mergeConfiguration({}, this.defaults, configuration) : Object.assign({}, this.defaults, configuration);
	},

	/**
	 * Returns a socket object. If it doesn't exist, it's created.
	 * It also registers the notification callback.
	 * @returns {SocketClient} a socket object
	 */
	socket() {
		if (typeof this._socket === "undefined") {
			this._socket = new SocketClient(this.name);
		}

		this._socket.setNotificationCallback((notification, payload) => {
			this.socketNotificationReceived(notification, payload);
		});

		return this._socket;
	},

	/**
	 * Retrieve the path to a module file.
	 * @param {string} fileName Filename
	 * @returns {string} the file path
	 */
	file(fileName) {
		return `${this.data.path}/${fileName}`.replace("//", "/");
	},

	/**
	 * Load all required stylesheets by requesting the DisplayController object to load the files.
	 * @returns {Promise<void>}
	 */
	loadStyles() {
		return this.loadDependencies("getStyles");
	},

	/**
	 * Load all required scripts by requesting the DisplayController object to load the files.
	 * @returns {Promise<void>}
	 */
	loadScripts() {
		return this.loadDependencies("getScripts");
	},

	/**
	 * Helper method to load all dependencies.
	 * @param {string} functionName Function name to call to get scripts or styles.
	 * @returns {Promise<void>}
	 */
	async loadDependencies(functionName) {
		let dependencyList = this[functionName]();

		const loadNextDependency = async () => {
			if (dependencyList.length > 0) {
				const nextDependency = dependencyList[0];
				await ResourceLoader.loadFileForModule(nextDependency, this);
				dependencyList = dependencyList.slice(1);
				await loadNextDependency();
			} else {
				return Promise.resolve();
			}
		};

		await loadNextDependency();
	},

	/**
	 * Load all translations.
	 * @returns {Promise<void>}
	 */
	async loadTranslations() {
		const translationMap = this.getTranslations() || {};
		const languageCode = config.language.toLowerCase();

		const availableLanguages = Object.keys(translationMap);
		const fallbackLanguageCode = availableLanguages[0];

		if (availableLanguages.length === 0) {
			return;
		}

		const translationFilePath = translationMap[languageCode];
		const fallbackTranslationFilePath = translationMap[fallbackLanguageCode];

		if (!translationFilePath) {
			return TranslationManager.load(this, fallbackTranslationFilePath, true);
		}

		await TranslationManager.load(this, translationFilePath, false);

		if (translationFilePath !== fallbackTranslationFilePath) {
			return TranslationManager.load(this, fallbackTranslationFilePath, true);
		}
	},

	/**
	 * Request the translation for a given key with optional variables and default value.
	 * @param {string} key The key of the string to translate
	 * @param {string|object} [defaultValueOrVariables] The default value or variables for translating.
	 * @param {string} [defaultValue] The default value with variables.
	 * @returns {string} the translated key
	 */
	translate(key, defaultValueOrVariables, defaultValue) {
		if (typeof defaultValueOrVariables === "object") {
			return TranslationManager.translate(this, key, defaultValueOrVariables) || defaultValue || "";
		}
		return TranslationManager.translate(this, key) || defaultValueOrVariables || "";
	},

	/**
	 * Request an (animated) update of the module.
	 * @param {number|object} [refreshOptions] The speed of the animation or object with for refreshOptions (speed/animates)
	 */
	updateDom(refreshOptions) {
		window.DisplayController.updateDom(this, refreshOptions);
	},

	/**
	 * Send a notification to all modules.
	 * @param {string} notification The identifier of the notification.
	 * @param {object} payload The payload of the notification.
	 */
	sendNotification(notification, payload) {
		window.DisplayController.sendNotification(notification, payload, this);
	},

	/**
	 * Send a socket notification to the node helper.
	 * @param {string} notification The identifier of the notification.
	 * @param {object} payload The payload of the notification.
	 */
	sendSocketNotification(notification, payload) {
		this.socket().sendNotification(notification, payload);
	},

	/**
	 * Hide this module.
	 * @param {number} animationSpeed The speed of the hide animation.
	 * @param {Promise} completionCallback Called when the animation is done.
	 * @param {object} [options] Optional settings for the hide method.
	 */
	hide(animationSpeed, completionCallback, options = {}) {
		let usedCallback = completionCallback || () => {};
		let usedOptions = options;

		if (typeof completionCallback === "object") {
			Log.error("Parameter mismatch in module.hide: callback is not an optional parameter!");
			usedOptions = completionCallback;
			usedCallback = () => {};
		}

		window.DisplayController.hideModule(
			this,
			animationSpeed,
			() => {
				this.suspend();
				usedCallback();
			},
			usedOptions
		);
	},

	/**
	 * Show this module.
	 * @param {number} animationSpeed The speed of the show animation.
	 * @param {Promise} completionCallback Called when the animation is done.
	 * @param {object} [options] Optional settings for the show method.
	 */
	show(animationSpeed, completionCallback, options) {
		let usedCallback = completionCallback || () => {};
		let usedOptions = options;

		if (typeof completionCallback === "object") {
			Log.error("Parameter mismatch in module.show: callback is not an optional parameter!");
			usedOptions = completionCallback;
			usedCallback = () => {};
		}

		window.DisplayController.showModule(
			this,
			animationSpeed,
			() => {
				this.resume();
				usedCallback();
			},
			usedOptions
		);
	}
});

/**
 * Merging ShrekMirror (or other) default/config script by @bugsounet
 * Merge 2 objects or/with array
 *
 * Usage:
 * -------
 * this.config = mergeConfiguration({}, this.defaults, this.config)
 * -------
 * arg1: initial object
 * arg2: config model
 * arg3: config to merge
 * -------
 * why using it ?
 * Object.assign() function don't to all job
 * it don't merge all thing in deep
 * -> object in object and array is not merging
 * -------
 *
 * Todo: idea of Mich determinate what do you want to merge or not
 * @param {object} result the initial object
 * @returns {object} the merged config
 */
function mergeConfiguration(result) {
	const mergeStack = Array.prototype.slice.call(arguments, 1);
	let item, key;

	while (mergeStack.length) {
		item = mergeStack.shift();
		for (key in item) {
			if (item.hasOwnProperty(key)) {
				if (typeof result[key] === "object" && result[key] && Object.prototype.toString.call(result[key]) !== "[object Array]") {
					if (typeof item[key] === "object" && item[key] !== null) {
						result[key] = mergeConfiguration({}, result[key], item[key]);
					} else {
						result[key] = item[key];
					}
				} else {
					result[key] = item[key];
				}
			}
		}
	}
	return result;
}

Module.definitions = {};

Module.create = (name) => {
	// Make sure module definition is available.
	if (!Module.definitions[name]) {
		return;
	}

	const componentDefinition = Module.definitions[name];
	const clonedDefinition = cloneObject(componentDefinition);

	// Note that we clone the definition. Otherwise the objects are shared, which gives problems.
	const ComponentClass = Module.extend(clonedDefinition);

	return new ComponentClass();
};

Module.register = (name, componentDefinition) => {
	if (componentDefinition.requiresVersion) {
		Log.log(`Check ShrekMirror version for module '${name}' - Minimum version:  ${componentDefinition.requiresVersion} - Current version: ${window.displayVersion}`);
		if (compareVersions(window.displayVersion, componentDefinition.requiresVersion) >= 0) {
			Log.log("Version is ok!");
		} else {
			Log.warn(`Version is incorrect. Skip module: '${name}'`);
			return;
		}
	}
	Log.log(`Module registered: ${name}`);
	Module.definitions[name] = componentDefinition;
};

window.Module = Module;

/**
 * Compare two semantic version numbers and return the difference.
 * @param {string} versionA Version number a.
 * @param {string} versionB Version number b.
 * @returns {number} A positive number if a is larger than b, a negative
 * number if a is smaller and 0 if they are the same
 */
function compareVersions(versionA, versionB) {
	const stripZeroRegex = /(\.0+)+$/;
	const segmentsA = versionA.replace(stripZeroRegex, "").split(".");
	const segmentsB = versionB.replace(stripZeroRegex, "").split(".");
	const minLength = Math.min(segmentsA.length, segmentsB.length);

	for (let i = 0; i < minLength; i++) {
		let diff = parseInt(segmentsA[i], 10) - parseInt(segmentsB[i], 10);
		if (diff) {
			return diff;
		}
	}
	return segmentsA.length - segmentsB.length;
}

