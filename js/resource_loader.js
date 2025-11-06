/* global defaultModules, vendor */

const ResourceLoader = (() => {

	/* Create helper variables */

	const loadedModuleFiles = [];
	const loadedFiles = [];
	const componentInstances = [];

	/* Private Methods */

	/**
	 * Retrieve object of env variables.
	 * @returns {object} with key: values as assembled in js/server_functions.js
	 */
	const fetchEnvironmentVariables = async () => {
		const response = await fetch(`${location.protocol}//${location.host}${config.basePath}env`);
		return JSON.parse(await response.text());
	};

	/**
	 * Loops through all modules and requests start for every module.
	 */
	const startComponents = async () => {
		const componentPromises = [];
		for (const component of componentInstances) {
			try {
				componentPromises.push(component.start());
			} catch (error) {
				Log.error(`Error when starting node_helper for module ${component.name}:`);
				Log.error(error);
			}
		}

		const results = await Promise.allSettled(componentPromises);

		// Log errors that happened during async node_helper startup
		results.forEach((result) => {
			if (result.status === "rejected") {
				Log.error(result.reason);
			}
		});

		// Notify core of loaded modules.
		window.DisplayController.componentsStarted(componentInstances);

		// Starting modules also hides any modules that have requested to be initially hidden
		for (const thisComponent of componentInstances) {
			if (thisComponent.data.hiddenOnStartup) {
				Log.info(`Initially hiding ${thisComponent.name}`);
				thisComponent.hide();
			}
		}
	};

	/**
	 * Retrieve list of all modules.
	 * @returns {object[]} module data as configured in config
	 */
	const getAllComponents = () => {
		const allComponents = config.modules.filter((module) => (module.module !== undefined) && (window.DisplayController.getAvailableModulePositions.indexOf(module.position) > -1 || typeof (module.position) === "undefined"));
		return allComponents;
	};

	/**
	 * Generate array with module information including module paths.
	 * @returns {object[]} Module information.
	 */
	const getComponentData = async () => {
		const components = getAllComponents();
		const componentFiles = [];
		const envVars = await fetchEnvironmentVariables();

		components.forEach((componentData, index) => {
			const component = componentData.module;

			const pathElements = component.split("/");
			const componentName = pathElements[pathElements.length - 1];
			let componentFolder = `${envVars.modulesDir}/${component}`;

			if (defaultModules.indexOf(componentName) !== -1) {
				const defaultComponentFolder = `service_modules/default/${component}`;
				if (window.name !== "jsdom") {
					componentFolder = defaultComponentFolder;
				} else {
					// running in Jest, allow defaultModules placed under moduleDir for testing
					if (envVars.modulesDir === "service_modules") {
						componentFolder = defaultComponentFolder;
					}
				}
			}

			if (componentData.disabled === true) {
				return;
			}

			componentFiles.push({
				index: index,
				identifier: `module_${index}_${component}`,
				name: componentName,
				path: `${componentFolder}/`,
				file: `${componentName}.js`,
				position: componentData.position,
				animateIn: componentData.animateIn,
				animateOut: componentData.animateOut,
				hiddenOnStartup: componentData.hiddenOnStartup,
				header: componentData.header,
				configDeepMerge: typeof componentData.configDeepMerge === "boolean" ? componentData.configDeepMerge : false,
				config: componentData.config,
				classes: typeof componentData.classes !== "undefined" ? `${componentData.classes} ${component}` : component,
				order: (typeof componentData.order === "number" && Number.isInteger(componentData.order)) ? componentData.order : 0
			});
		});

		return componentFiles;
	};

	/**
	 * Load modules via ajax request and create module objects.
	 * @param {object} component Information about the module we want to load.
	 * @returns {Promise<void>} resolved when module is loaded
	 */
	const loadComponent = async (component) => {
		const url = component.path + component.file;

		/**
		 * @returns {Promise<void>}
		 */
		const afterLoad = async () => {
			const componentObject = Module.create(component.name);
			if (componentObject) {
				await bootstrapComponent(component, componentObject);
			}
		};

		if (loadedModuleFiles.indexOf(url) !== -1) {
			await afterLoad();
		} else {
			await loadFile(url);
			loadedModuleFiles.push(url);
			await afterLoad();
		}
	};

	/**
	 * Bootstrap modules by setting the module data and loading the scripts & styles.
	 * @param {object} component Information about the module we want to load.
	 * @param {Module} componentObj Modules instance.
	 */
	const bootstrapComponent = async (component, componentObj) => {
		Log.info(`Bootstrapping module: ${component.name}`);
		componentObj.setData(component);

		await componentObj.loadScripts();
		Log.log(`Scripts loaded for: ${component.name}`);

		await componentObj.loadStyles();
		Log.log(`Styles loaded for: ${component.name}`);

		await componentObj.loadTranslations();
		Log.log(`Translations loaded for: ${component.name}`);

		componentInstances.push(componentObj);
	};

	/**
	 * Load a script or stylesheet by adding it to the dom.
	 * @param {string} fileName Path of the file we want to load.
	 * @returns {Promise} resolved when the file is loaded
	 */
	const loadFile = async (fileName) => {
		const fileExtension = fileName.slice((Math.max(0, fileName.lastIndexOf(".")) || Infinity) + 1);
		let scriptElement, stylesheetElement;

		switch (fileExtension.toLowerCase()) {
			case "js":
				return new Promise((resolve) => {
					Log.log(`Load script: ${fileName}`);
					scriptElement = document.createElement("script");
					scriptElement.type = "text/javascript";
					scriptElement.src = fileName;
					scriptElement.onload = () => {
						resolve();
					};
					scriptElement.onerror = () => {
						Log.error("Error on loading script:", fileName);
						scriptElement.remove();
						resolve();
					};
					document.getElementsByTagName("body")[0].appendChild(scriptElement);
				});
			case "css":
				return new Promise((resolve) => {
					Log.log(`Load stylesheet: ${fileName}`);

					stylesheetElement = document.createElement("link");
					stylesheetElement.rel = "stylesheet";
					stylesheetElement.type = "text/css";
					stylesheetElement.href = fileName;
					stylesheetElement.onload = () => {
						resolve();
					};
					stylesheetElement.onerror = () => {
						Log.error("Error on loading stylesheet:", fileName);
						stylesheetElement.remove();
						resolve();
					};
					document.getElementsByTagName("head")[0].appendChild(stylesheetElement);
				});
		}
	};

	/* Public Methods */
	return {

		/**
		 * Load all modules as defined in the config.
		 */
		async loadModules() {
			const componentData = await getComponentData();
			const envVars = await fetchEnvironmentVariables();
			const customCss = envVars.customCss;

			// Load all modules
			for (const component of componentData) {
				await loadComponent(component);
			}

			// Load custom.css
			// Since this happens after loading the modules,
			// it overwrites the default styles.
			await loadFile(customCss);

			// Start all modules.
			await startComponents();
		},

		/**
		 * Load a file (script or stylesheet).
		 * Prevent double loading and search for files in the vendor folder.
		 * @param {string} fileName Path of the file we want to load.
		 * @param {Module} component The module that calls the loadFile function.
		 * @returns {Promise} resolved when the file is loaded
		 */
		async loadFileForModule(fileName, component) {
			if (loadedFiles.indexOf(fileName.toLowerCase()) !== -1) {
				Log.log(`File already loaded: ${fileName}`);
				return;
			}

			if (fileName.indexOf("http://") === 0 || fileName.indexOf("https://") === 0 || fileName.indexOf("/") !== -1) {
				// This is an absolute or relative path.
				// Load it and then return.
				loadedFiles.push(fileName.toLowerCase());
				return loadFile(fileName);
			}

			if (vendor[fileName] !== undefined) {
				// This file is available in the vendor folder.
				// Load it from this vendor folder.
				loadedFiles.push(fileName.toLowerCase());
				return loadFile(`${vendor[fileName]}`);
			}

			// File not loaded yet.
			// Load it based on the module path.
			loadedFiles.push(fileName.toLowerCase());
			return loadFile(component.file(fileName));
		}
	};
})();

