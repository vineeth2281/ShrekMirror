/* global Class, xyz */

/*
 * Simple JavaScript Inheritance
 * By John Resig https://johnresig.com/
 *
 * Inspired by base2 and Prototype
 *
 * MIT Licensed.
 */
(() => {
	let isInitializing = false;
	const functionTest = (/xyz/).test(() => {
		xyz;
	})
		? /\b_super\b/
		: /.*/;

	// The base Class implementation (does nothing)
	this.Class = () => {};

	// Create a new Class that inherits from this class
	Class.extend = (properties) => {
		let parentClass = this.prototype;

		/*
		 * Instantiate a base class (but only create the instance,
		 * don't run the init constructor)
		 */
		isInitializing = true;
		const prototypeInstance = new this();
		isInitializing = false;

		// Make a copy of all prototype properties, to prevent reference issues.
		for (const prop in prototypeInstance) {
			prototypeInstance[prop] = cloneObject(prototypeInstance[prop]);
		}

		// Copy the properties over onto the new prototype
		for (const name in properties) {
			// Check if we're overwriting an existing function
			prototypeInstance[name]
				= typeof properties[name] === "function" && typeof parentClass[name] === "function" && functionTest.test(properties[name])
					? ((name, fn) => {
						return function () {
							const temp = this._super;

							/*
							 * Add a new ._super() method that is the same method
							 * but on the super-class
							 */
							this._super = parentClass[name];

							/*
							 * The method only need to be bound temporarily, so we
							 * remove it when we're done executing
							 */
							const ret = fn.apply(this, arguments);
							this._super = temp;

							return ret;
						};
					}(name, properties[name]))
					: properties[name];
		}

		/**
		 * The dummy class constructor
		 */
		function Class() {
			// All construction is actually done in the init method
			if (!isInitializing && this.init) {
				this.init.apply(this, arguments);
			}
		}

		// Populate our constructed prototype object
		Class.prototype = prototypeInstance;

		// Enforce the constructor to be what we expect
		Class.prototype.constructor = Class;

		// And make this class extendable
		Class.extend = arguments.callee;

		return Class;
	};
})();

/**
 * Define the clone method for later use. Helper Method.
 * @param {object} obj Object to be cloned
 * @returns {object} the cloned object
 */
function cloneObject(obj) {
	if (obj === null || typeof obj !== "object") {
		return obj;
	}

	if (obj.constructor.name === "RegExp") {
		return new RegExp(obj);
	}

	const cloned = obj.constructor(); // give cloned the original obj's constructor
	for (const key in obj) {
		cloned[key] = cloneObject(obj[key]);

		if (key === "lockStrings") {
			Log.log(key);
		}
	}

	return cloned;
}

/*************** DO NOT EDIT THE LINE BELOW ***************/
if (typeof module !== "undefined") {
	module.exports = Class;
}

