/* global ResourceLoader, defaults, TranslationManager, applyAnimationCSS, removeAnimationCSS, AnimationCSSIn, AnimationCSSOut, componentPositions */

const CoreController = (() => {
	let componentList = [];

	/* Private Methods */

	/**
	 * Create dom objects for all modules that are configured for a specific position.
	 */
	const buildDOMElements = () => {
		const domBuildPromises = [];

		componentList.forEach((component) => {
			if (typeof component.data.position !== "string") {
				return;
			}

			let animationInValue = null;
			// check if have valid animateIn in module definition (component.data.animateIn)
			if (component.data.animateIn && AnimationCSSIn.indexOf(component.data.animateIn) !== -1) animationInValue = component.data.animateIn;

			const containerElement = findContainerElement(component.data.position);

			const domElement = document.createElement("div");
			domElement.id = component.identifier;
			domElement.className = component.name;

			if (typeof component.data.classes === "string") {
				domElement.className = `module ${domElement.className} ${component.data.classes}`;
			}

			domElement.style.order = (typeof component.data.order === "number" && Number.isInteger(component.data.order)) ? component.data.order : 0;

			domElement.opacity = 0;
			containerElement.appendChild(domElement);

			const componentHeader = document.createElement("header");
			componentHeader.innerHTML = component.getHeader();
			componentHeader.className = "module-header";
			domElement.appendChild(componentHeader);

			if (typeof component.getHeader() === "undefined" || component.getHeader() !== "") {
				componentHeader.style.display = "none;";
			} else {
				componentHeader.style.display = "block;";
			}

			const componentContent = document.createElement("div");
			componentContent.className = "module-content";
			domElement.appendChild(componentContent);

			// create the domBuildPromise with AnimateCSS (with animateIn of module definition)
			// or just display it
			let domBuildPromise;
			if (animationInValue) domBuildPromise = refreshDOM(component, { options: { speed: 1000, animate: { in: animationInValue } } }, true);
			else domBuildPromise = refreshDOM(component, 0);

			domBuildPromises.push(domBuildPromise);
			domBuildPromise
				.then(() => {
					broadcastNotification("MODULE_DOM_CREATED", null, null, component);
				})
				.catch(Log.error);
		});

		refreshContainerStates();

		Promise.all(domBuildPromises).then(() => {
			broadcastNotification("DOM_OBJECTS_CREATED");
		});
	};

	/**
	 * Select the wrapper dom object for a specific position.
	 * @param {string} position The name of the position.
	 * @returns {HTMLElement | void} the wrapper element
	 */
	const findContainerElement = (position) => {
		const cssClasses = position.replace("_", " ");
		const parentContainer = document.getElementsByClassName(cssClasses);
		if (parentContainer.length > 0) {
			const container = parentContainer[0].getElementsByClassName("container");
			if (container.length > 0) {
				return container[0];
			}
		}
	};

	/**
	 * Send a notification to all modules.
	 * @param {string} notification The identifier of the notification.
	 * @param {object} payload The payload of the notification.
	 * @param {Module} sender The module that sent the notification.
	 * @param {Module} [sendTo] The (optional) module to send the notification to.
	 */
	const broadcastNotification = (notification, payload, sender, sendTo) => {
		for (const idx in componentList) {
			const component = componentList[idx];
			if (component !== sender && (!sendTo || component === sendTo)) {
				component.notificationReceived(notification, payload, sender);
			}
		}
	};

	/**
	 * Update the dom for a specific module.
	 * @param {Module} component The module that needs an update.
	 * @param {object|number} [refreshOptions] The (optional) number of microseconds for the animation or object with refreshOptions (speed/animates)
	 * @param {boolean} [buildAnimatedDOM] for displaying only animateIn (used on first start of DisplayController)
	 * @returns {Promise} Resolved when the dom is fully updated.
	 */
	const refreshDOM = (component, refreshOptions, buildAnimatedDOM = false) => {
		return new Promise((resolve) => {
			let animationSpeed = refreshOptions;
			let animationOut = null;
			let animationIn = null;
			if (typeof refreshOptions === "object") {
				if (typeof refreshOptions.options === "object" && refreshOptions.options.speed !== undefined) {
					animationSpeed = refreshOptions.options.speed;
					Log.debug(`refreshDOM: ${component.identifier} Has speed in object: ${animationSpeed}`);
					if (typeof refreshOptions.options.animate === "object") {
						animationOut = refreshOptions.options.animate.out;
						animationIn = refreshOptions.options.animate.in;
						Log.debug(`refreshDOM: ${component.identifier} Has animate in object: out->${animationOut}, in->${animationIn}`);
					}
				} else {
					Log.debug(`refreshDOM: ${component.identifier} Has no speed in object`);
					animationSpeed = 0;
				}
			}

			const updatedHeader = component.getHeader();
			let updatedContentPromise = component.getDom();

			if (!(updatedContentPromise instanceof Promise)) {
				// convert to a promise if not already one to avoid if/else's everywhere
				updatedContentPromise = Promise.resolve(updatedContentPromise);
			}

			updatedContentPromise
				.then((updatedContent) => {
					const refreshPromise = refreshDOMWithContent(component, animationSpeed, updatedHeader, updatedContent, animationOut, animationIn, buildAnimatedDOM);

					refreshPromise.then(resolve).catch(Log.error);
				})
				.catch(Log.error);
		});
	};

	/**
	 * Update the dom with the specified content
	 * @param {Module} component The module that needs an update.
	 * @param {number} [animationSpeed] The (optional) number of microseconds for the animation.
	 * @param {string} updatedHeader The new header that is generated.
	 * @param {HTMLElement} updatedContent The new content that is generated.
	 * @param {string} [animationOut] AnimateCss animation name before hidden
	 * @param {string} [animationIn] AnimateCss animation name on show
	 * @param {boolean} [buildAnimatedDOM] for displaying only animateIn (used on first start)
	 * @returns {Promise} Resolved when the module dom has been updated.
	 */
	const refreshDOMWithContent = (component, animationSpeed, updatedHeader, updatedContent, animationOut, animationIn, buildAnimatedDOM = false) => {
		return new Promise((resolve) => {
			if (component.hidden || !animationSpeed) {
				refreshComponentContent(component, updatedHeader, updatedContent);
				resolve();
				return;
			}

			if (!componentNeedsRefresh(component, updatedHeader, updatedContent)) {
				resolve();
				return;
			}

			if (!animationSpeed) {
				refreshComponentContent(component, updatedHeader, updatedContent);
				resolve();
				return;
			}

			if (buildAnimatedDOM && animationIn !== null) {
				Log.debug(`${component.identifier} buildAnimatedDOM (${animationIn})`);
				refreshComponentContent(component, updatedHeader, updatedContent);
				if (!component.hidden) {
					displayComponent(component, animationSpeed, null, { animate: animationIn });
				}
				resolve();
				return;
			}

			concealComponent(
				component,
				animationSpeed / 2,
				() => {
					refreshComponentContent(component, updatedHeader, updatedContent);
					if (!component.hidden) {
						displayComponent(component, animationSpeed / 2, null, { animate: animationIn });
					}
					resolve();
				},
				{ animate: animationOut }
			);
		});
	};

	/**
	 * Check if the content has changed.
	 * @param {Module} component The module to check.
	 * @param {string} updatedHeader The new header that is generated.
	 * @param {HTMLElement} updatedContent The new content that is generated.
	 * @returns {boolean} True if the module need an update, false otherwise
	 */
	const componentNeedsRefresh = (component, updatedHeader, updatedContent) => {
		const componentContainer = document.getElementById(component.identifier);
		if (componentContainer === null) {
			return false;
		}

		const contentContainer = componentContainer.getElementsByClassName("module-content");
		const headerContainer = componentContainer.getElementsByClassName("module-header");

		let headerNeedsRefresh = false;
		let contentNeedsRefresh;

		if (headerContainer.length > 0) {
			headerNeedsRefresh = updatedHeader !== headerContainer[0].innerHTML;
		}

		const tempContentContainer = document.createElement("div");
		tempContentContainer.appendChild(updatedContent);
		contentNeedsRefresh = tempContentContainer.innerHTML !== contentContainer[0].innerHTML;

		return headerNeedsRefresh || contentNeedsRefresh;
	};

	/**
	 * Update the content of a module on screen.
	 * @param {Module} component The module to check.
	 * @param {string} updatedHeader The new header that is generated.
	 * @param {HTMLElement} updatedContent The new content that is generated.
	 */
	const refreshComponentContent = (component, updatedHeader, updatedContent) => {
		const componentContainer = document.getElementById(component.identifier);
		if (componentContainer === null) {
			return;
		}
		const headerContainer = componentContainer.getElementsByClassName("module-header");
		const contentContainer = componentContainer.getElementsByClassName("module-content");

		contentContainer[0].innerHTML = "";
		contentContainer[0].appendChild(updatedContent);

		headerContainer[0].innerHTML = updatedHeader;
		if (headerContainer.length > 0 && updatedHeader) {
			headerContainer[0].style.display = "block";
		} else {
			headerContainer[0].style.display = "none";
		}
	};

	/**
	 * Hide the module.
	 * @param {Module} component The module to hide.
	 * @param {number} animationSpeed The speed of the hide animation.
	 * @param {Promise} completionCallback Called when the animation is done.
	 * @param {object} [options] Optional settings for the hide method.
	 */
	const concealComponent = (component, animationSpeed, completionCallback, options = {}) => {
		// set lockString if set in options.
		if (options.lockString) {
			// Log.log("Has lockstring: " + options.lockString);
			if (component.lockStrings.indexOf(options.lockString) === -1) {
				component.lockStrings.push(options.lockString);
			}
		}

		const componentContainer = document.getElementById(component.identifier);
		if (componentContainer !== null) {
			clearTimeout(component.showHideTimer);
			// reset all animations if needed
			if (component.hasAnimateOut) {
				removeAnimationCSS(component.identifier, component.hasAnimateOut);
				Log.debug(`${component.identifier} Force remove animateOut (in hide): ${component.hasAnimateOut}`);
				component.hasAnimateOut = false;
			}
			if (component.hasAnimateIn) {
				removeAnimationCSS(component.identifier, component.hasAnimateIn);
				Log.debug(`${component.identifier} Force remove animateIn (in hide): ${component.hasAnimateIn}`);
				component.hasAnimateIn = false;
			}
			// animationName for verify if we are using AnimateCSS library
			// we check AnimationCSSOut Array for validate it
			// and finally return the animate name or `null` (for default DisplayController animation)
			let animationName = null;
			// check if have valid animateOut in module definition (component.data.animateOut)
			if (component.data.animateOut && AnimationCSSOut.indexOf(component.data.animateOut) !== -1) animationName = component.data.animateOut;
			// can't be override with options.animate
			else if (options.animate && AnimationCSSOut.indexOf(options.animate) !== -1) animationName = options.animate;

			if (animationName) {
				// with AnimateCSS
				Log.debug(`${component.identifier} Has animateOut: ${animationName}`);
				component.hasAnimateOut = animationName;
				applyAnimationCSS(component.identifier, animationName, animationSpeed / 1000);
				component.showHideTimer = setTimeout(() => {
					removeAnimationCSS(component.identifier, animationName);
					Log.debug(`${component.identifier} Remove animateOut: ${component.hasAnimateOut}`);
					// AnimateCSS is now done
					componentContainer.style.opacity = 0;
					componentContainer.classList.add("hidden");
					componentContainer.style.position = "fixed";
					component.hasAnimateOut = false;

					refreshContainerStates();
					if (typeof completionCallback === "function") {
						completionCallback();
					}
				}, animationSpeed);
			} else {
				// default DisplayController Animate
				componentContainer.style.transition = `opacity ${animationSpeed / 1000}s`;
				componentContainer.style.opacity = 0;
				componentContainer.classList.add("hidden");
				component.showHideTimer = setTimeout(() => {
					// To not take up any space, we just make the position absolute.
					// since it's fade out anyway, we can see it lay above or
					// below other modules. This works way better than adjusting
					// the .display property.
					componentContainer.style.position = "fixed";

					refreshContainerStates();

					if (typeof completionCallback === "function") {
						completionCallback();
					}
				}, animationSpeed);
			}
		} else {
			// invoke callback even if no content, issue 1308
			if (typeof completionCallback === "function") {
				completionCallback();
			}
		}
	};

	/**
	 * Show the module.
	 * @param {Module} component The module to show.
	 * @param {number} animationSpeed The speed of the show animation.
	 * @param {Promise} completionCallback Called when the animation is done.
	 * @param {object} [options] Optional settings for the show method.
	 */
	const displayComponent = (component, animationSpeed, completionCallback, options = {}) => {
		// remove lockString if set in options.
		if (options.lockString) {
			const index = component.lockStrings.indexOf(options.lockString);
			if (index !== -1) {
				component.lockStrings.splice(index, 1);
			}
		}

		// Check if there are no more lockStrings set, or the force option is set.
		// Otherwise cancel show action.
		if (component.lockStrings.length !== 0 && options.force !== true) {
			Log.log(`Will not show ${component.name}. LockStrings active: ${component.lockStrings.join(",")}`);
			if (typeof options.onError === "function") {
				options.onError(new Error("LOCK_STRING_ACTIVE"));
			}
			return;
		}
		// reset all animations if needed
		if (component.hasAnimateOut) {
			removeAnimationCSS(component.identifier, component.hasAnimateOut);
			Log.debug(`${component.identifier} Force remove animateOut (in show): ${component.hasAnimateOut}`);
			component.hasAnimateOut = false;
		}
		if (component.hasAnimateIn) {
			removeAnimationCSS(component.identifier, component.hasAnimateIn);
			Log.debug(`${component.identifier} Force remove animateIn (in show): ${component.hasAnimateIn}`);
			component.hasAnimateIn = false;
		}

		component.hidden = false;

		// If forced show, clean current lockStrings.
		if (component.lockStrings.length !== 0 && options.force === true) {
			Log.log(`Force show of module: ${component.name}`);
			component.lockStrings = [];
		}

		const componentContainer = document.getElementById(component.identifier);
		if (componentContainer !== null) {
			clearTimeout(component.showHideTimer);

			// animationName for verify if we are using AnimateCSS library
			// we check AnimationCSSIn Array for validate it
			// and finally return the animate name or `null` (for default DisplayController animation)
			let animationName = null;
			// check if have valid animateOut in module definition (component.data.animateIn)
			if (component.data.animateIn && AnimationCSSIn.indexOf(component.data.animateIn) !== -1) animationName = component.data.animateIn;
			// can't be override with options.animate
			else if (options.animate && AnimationCSSIn.indexOf(options.animate) !== -1) animationName = options.animate;

			if (!animationName) componentContainer.style.transition = `opacity ${animationSpeed / 1000}s`;
			// Restore the position. See concealComponent() for more info.
			componentContainer.style.position = "static";
			componentContainer.classList.remove("hidden");

			refreshContainerStates();

			// Waiting for DOM-changes done in refreshContainerStates before we can start the animation.
			const dummy = componentContainer.parentElement.parentElement.offsetHeight;
			componentContainer.style.opacity = 1;

			if (animationName) {
				// with AnimateCSS
				Log.debug(`${component.identifier} Has animateIn: ${animationName}`);
				component.hasAnimateIn = animationName;
				applyAnimationCSS(component.identifier, animationName, animationSpeed / 1000);
				component.showHideTimer = setTimeout(() => {
					removeAnimationCSS(component.identifier, animationName);
					Log.debug(`${component.identifier} Remove animateIn: ${animationName}`);
					component.hasAnimateIn = false;
					if (typeof completionCallback === "function") {
						completionCallback();
					}
				}, animationSpeed);
			} else {
				// default DisplayController Animate
				component.showHideTimer = setTimeout(() => {
					if (typeof completionCallback === "function") {
						completionCallback();
					}
				}, animationSpeed);
			}
		} else {
			// invoke callback
			if (typeof completionCallback === "function") {
				completionCallback();
			}
		}
	};

	/**
	 * Checks for all positions if it has visible content.
	 * If not, if will hide the position to prevent unwanted margins.
	 * This method should be called by the show and hide methods.
	 *
	 * Example:
	 * If the top_bar only contains the update notification. And no update is available,
	 * the update notification is hidden. The top bar still occupies space making for
	 * an ugly top margin. By using this function, the top bar will be hidden if the
	 * update notification is not visible.
	 */

	const refreshContainerStates = () => {
		componentPositions.forEach((position) => {
			const container = findContainerElement(position);
			const componentContainers = container.getElementsByClassName("module");

			let shouldShowContainer = false;
			Array.prototype.forEach.call(componentContainers, (componentContainer) => {
				if (componentContainer.style.position === "" || componentContainer.style.position === "static") {
					shouldShowContainer = true;
				}
			});

			// move container definitions to main CSS
			container.className = shouldShowContainer ? "container" : "container hidden";
		});
	};

	/**
	 * Loads the core config and combines it with the system defaults.
	 */
		const loadConfiguration = () => {
		// FIXME: Think about how to pass config around without breaking tests
		if (typeof config === "undefined") {
			config = defaults;
			Log.error("Config file is missing! Please create a config file.");
			return;
		}

		config = Object.assign({}, defaults, config);
	};

	/**
	 * Adds special selectors on a collection of modules.
	 * @param {Module[]} componentList Array of modules.
	 */
	const attachSelectionMethods = (componentList) => {

		/**
		 * Filter modules with the specified classes.
		 * @param {string|string[]} className one or multiple classnames (array or space divided).
		 * @returns {Module[]} Filtered collection of modules.
		 */
		const filterWithClass = (className) => {
			return filterByClass(className, true);
		};

		/**
		 * Filter modules without the specified classes.
		 * @param {string|string[]} className one or multiple classnames (array or space divided).
		 * @returns {Module[]} Filtered collection of modules.
		 */
		const filterWithoutClass = (className) => {
			return filterByClass(className, false);
		};

		/**
		 * Filters a collection of modules based on classname(s).
		 * @param {string|string[]} className one or multiple classnames (array or space divided).
		 * @param {boolean} shouldInclude if the filter should include or exclude the modules with the specific classes.
		 * @returns {Module[]} Filtered collection of modules.
		 */
		const filterByClass = (className, shouldInclude) => {
			let searchClassList = className;
			if (typeof className === "string") {
				searchClassList = className.split(" ");
			}

			const filteredComponents = componentList.filter((component) => {
				const classList = component.data.classes.toLowerCase().split(" ");

				for (const searchClass of searchClassList) {
					if (classList.indexOf(searchClass.toLowerCase()) !== -1) {
						return shouldInclude;
					}
				}

				return !shouldInclude;
			});

			attachSelectionMethods(filteredComponents);
			return filteredComponents;
		};

		/**
		 * Removes a module instance from the collection.
		 * @param {object} component The module instance to remove from the collection.
		 * @returns {Module[]} Filtered collection of modules.
		 */
		const excludeComponent = (component) => {
			const filteredComponents = componentList.filter((comp) => {
				return comp.identifier !== component.identifier;
			});

			attachSelectionMethods(filteredComponents);
			return filteredComponents;
		};

		/**
		 * Walks thru a collection of modules and executes the callback with the module as an argument.
		 * @param {module} callback The function to execute with the module as an argument.
		 */
		const iterateComponents = (callback) => {
			componentList.map((component) => {
				callback(component);
			});
		};

		if (typeof componentList.withClass === "undefined") {
			Object.defineProperty(componentList, "withClass", { value: filterWithClass, enumerable: false });
		}
		if (typeof componentList.exceptWithClass === "undefined") {
			Object.defineProperty(componentList, "exceptWithClass", { value: filterWithoutClass, enumerable: false });
		}
		if (typeof componentList.exceptModule === "undefined") {
			Object.defineProperty(componentList, "exceptModule", { value: excludeComponent, enumerable: false });
		}
		if (typeof componentList.enumerate === "undefined") {
			Object.defineProperty(componentList, "enumerate", { value: iterateComponents, enumerable: false });
		}
	};

	return {

		/* Public Methods */

		/**
		 * Main init method.
		 */
		async initialize() {
			Log.info("Initializing DisplayController.");
			loadConfiguration();

			Log.setLogLevel(config.logLevel);

			await TranslationManager.loadCoreTranslations(config.language);
			await ResourceLoader.loadModules();
		},

		/**
		 * Gets called when all modules are started.
		 * @param {Module[]} componentInstances All module instances.
		 */
		componentsStarted(componentInstances) {
			componentList = [];
			let startupTimestamp = "";

			componentInstances.forEach((component) => componentList.push(component));

			Log.info("All modules started!");
			broadcastNotification("ALL_MODULES_STARTED");

			buildDOMElements();

			if (config.reloadAfterServerRestart) {
				setInterval(async () => {
					// if server startup time has changed (which means server was restarted)
					// the client reloads the mm page
					try {
						const response = await fetch(`${location.protocol}//${location.host}${config.basePath}startup`);
						const currentTimestamp = await response.text();
						if (startupTimestamp === "") startupTimestamp = currentTimestamp;
						if (startupTimestamp !== currentTimestamp) {
							startupTimestamp = "";
							window.location.reload(true);
							Log.warn("Refreshing Website because server was restarted");
						}
					} catch (error) {
						Log.error(`DisplayController not reachable: ${error}`);
					}
				}, config.checkServerInterval);
			}
		},

		/**
		 * Send a notification to all modules.
		 * @param {string} notification The identifier of the notification.
		 * @param {object} payload The payload of the notification.
		 * @param {Module} sender The module that sent the notification.
		 */
		sendNotification(notification, payload, sender) {
			if (arguments.length < 3) {
				Log.error("sendNotification: Missing arguments.");
				return;
			}

			if (typeof notification !== "string") {
				Log.error("sendNotification: Notification should be a string.");
				return;
			}

			if (!(sender instanceof Module)) {
				Log.error("sendNotification: Sender should be a module.");
				return;
			}

			// Further implementation is done in the private method.
			broadcastNotification(notification, payload, sender);
		},

		/**
		 * Update the dom for a specific module.
		 * @param {Module} component The module that needs an update.
		 * @param {object|number} [refreshOptions] The (optional) number of microseconds for the animation or object with refreshOptions (speed/animates)
		 */
		updateDom(component, refreshOptions) {
			if (!(component instanceof Module)) {
				Log.error("updateDom: Sender should be a module.");
				return;
			}

			if (!component.data.position) {
				Log.warn("module tries to update the DOM without being displayed.");
				return;
			}

			// Further implementation is done in the private method.
			refreshDOM(component, refreshOptions).then(() => {
				// Once the update is complete and rendered, send a notification to the module that the DOM has been updated
				broadcastNotification("MODULE_DOM_UPDATED", null, null, component);
			});
		},

		/**
		 * Returns a collection of all modules currently active.
		 * @returns {Module[]} A collection of all modules currently active.
		 */
		getModules() {
			attachSelectionMethods(componentList);
			return componentList;
		},

		/**
		 * Hide the module.
		 * @param {Module} component The module to hide.
		 * @param {number} animationSpeed The speed of the hide animation.
		 * @param {Promise} completionCallback Called when the animation is done.
		 * @param {object} [options] Optional settings for the hide method.
		 */
		hideModule(component, animationSpeed, completionCallback, options) {
			component.hidden = true;
			concealComponent(component, animationSpeed, completionCallback, options);
		},

		/**
		 * Show the module.
		 * @param {Module} component The module to show.
		 * @param {number} animationSpeed The speed of the show animation.
		 * @param {Promise} completionCallback Called when the animation is done.
		 * @param {object} [options] Optional settings for the show method.
		 */
		showModule(component, animationSpeed, completionCallback, options) {
			// do not change component.hidden yet, only if we really show it later
			displayComponent(component, animationSpeed, completionCallback, options);
		},

		// Return all available module positions.
		getAvailableModulePositions: componentPositions
	};
})();

// Add polyfill for Object.assign.
if (typeof Object.assign !== "function") {
	(() => {
		Object.assign = (target) => {
			"use strict";
			if (target === undefined || target === null) {
				throw new TypeError("Cannot convert undefined or null to object");
			}
			const output = Object(target);
			for (let idx = 1; idx < arguments.length; idx++) {
				const source = arguments[idx];
				if (source !== undefined && source !== null) {
					for (const key in source) {
						if (source.hasOwnProperty(key)) {
							output[key] = source[key];
						}
					}
				}
			}
			return output;
		};
	})();
}

window.DisplayController = CoreController;
CoreController.initialize();

