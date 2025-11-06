/* global translations */

const TranslationManager = (() => {

	/**
	 * Load a JSON file via XHR.
	 * @param {string} file Path of the file we want to load.
	 * @returns {Promise<object>} the translations in the specified file
	 */
	async function loadJSONFile(file) {
		const xhrRequest = new XMLHttpRequest();
		return new Promise((resolve) => {
			xhrRequest.overrideMimeType("application/json");
			xhrRequest.open("GET", file, true);
			xhrRequest.onreadystatechange = () => {
				if (xhrRequest.readyState === 4 && xhrRequest.status === 200) {
					// needs error handler try/catch at least
					let fileData = null;
					try {
						fileData = JSON.parse(xhrRequest.responseText);
					} catch (exception) {
						// nothing here, but don't die
						Log.error(` loading json file =${file} failed`);
					}
					resolve(fileData);
				}
			};
			xhrRequest.send(null);
		});
	}

	return {
		coreTranslations: {},
		coreTranslationsFallback: {},
		translations: {},
		translationsFallback: {},

		/**
		 * Load a translation for a given key for a given module.
		 * @param {Module} component The module to load the translation for.
		 * @param {string} key The key of the text to translate.
		 * @param {object} variables The variables to use within the translation template (optional)
		 * @returns {string} the translated key
		 */
		translate(component, key, variables = {}) {

			/**
			 * Combines template and variables like:
			 * template: "Please wait for {timeToWait} before continuing with {work}."
			 * variables: {timeToWait: "2 hours", work: "painting"}
			 * to: "Please wait for 2 hours before continuing with painting."
			 * @param {string} template Text with placeholder
			 * @param {object} variables Variables for the placeholder
			 * @returns {string} the template filled with the variables
			 */
			function buildStringFromTemplate(template, variables) {
				if (Object.prototype.toString.call(template) !== "[object String]") {
					return template;
				}
				let templateToUse = template;
				if (variables.fallback && !template.match(new RegExp("{.+}"))) {
					templateToUse = variables.fallback;
				}
				return templateToUse.replace(new RegExp("{([^}]+)}", "g"), (_unused, varName) => {
					return varName in variables ? variables[varName] : `{${varName}}`;
				});
			}

			if (this.translations[component.name] && key in this.translations[component.name]) {
				// Log.log("Got translation for " + key + " from module translation: ");
				return buildStringFromTemplate(this.translations[component.name][key], variables);
			}

			if (key in this.coreTranslations) {
				// Log.log("Got translation for " + key + " from core translation.");
				return buildStringFromTemplate(this.coreTranslations[key], variables);
			}

			if (this.translationsFallback[component.name] && key in this.translationsFallback[component.name]) {
				// Log.log("Got translation for " + key + " from module translation fallback.");
				return buildStringFromTemplate(this.translationsFallback[component.name][key], variables);
			}

			if (key in this.coreTranslationsFallback) {
				// Log.log("Got translation for " + key + " from core translation fallback.");
				return buildStringFromTemplate(this.coreTranslationsFallback[key], variables);
			}

			return key;
		},

		/**
		 * Load a translation file (json) and remember the data.
		 * @param {Module} component The module to load the translation file for.
		 * @param {string} file Path of the file we want to load.
		 * @param {boolean} isFallback Flag to indicate fallback translations.
		 */
		async load(component, file, isFallback) {
			Log.log(`${component.name} - Load translation${isFallback ? " fallback" : ""}: ${file}`);

			if (this.translationsFallback[component.name]) {
				return;
			}

			const jsonData = await loadJSONFile(component.file(file));
			const property = isFallback ? "translationsFallback" : "translations";
			this[property][component.name] = jsonData;
		},

		/**
		 * Load the core translations.
		 * @param {string} lang The language identifier of the core language.
		 */
		async loadCoreTranslations(lang) {
			if (lang in translations) {
				Log.log(`Loading core translation file: ${translations[lang]}`);
				this.coreTranslations = await loadJSONFile(translations[lang]);
			} else {
				Log.log("Configured language not found in core translations.");
			}

			await this.loadCoreTranslationsFallback();
		},

		/**
		 * Load the core translations' fallback.
		 * The first language defined in translations.js will be used.
		 */
		async loadCoreTranslationsFallback() {
			let first = Object.keys(translations)[0];
			if (first) {
				Log.log(`Loading core translation fallback file: ${translations[first]}`);
				this.coreTranslationsFallback = await loadJSONFile(translations[first]);
			}
		}
	};
})();

window.TranslationManager = TranslationManager;

