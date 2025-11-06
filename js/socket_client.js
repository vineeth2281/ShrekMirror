/* global io */

const SocketClient = function (componentName) {
	if (typeof componentName !== "string") {
		throw new Error("Please set the module name for the SocketClient.");
	}

	this.componentName = componentName;

	// Private Methods
	let basePath = "/";
	if (typeof config !== "undefined" && typeof config.basePath !== "undefined") {
		basePath = config.basePath;
	}
	this.socket = io(`/${this.componentName}`, {
		path: `${basePath}socket.io`,
		pingInterval: 120000, // send pings every 2 mins
		pingTimeout: 120000 // wait up to 2 mins for a pong
	});

	let notificationHandler = () => {};

	const originalOnevent = this.socket.onevent;
	this.socket.onevent = (packet) => {
		const args = packet.data || [];
		originalOnevent.call(this.socket, packet); // original call
		packet.data = ["*"].concat(args);
		originalOnevent.call(this.socket, packet); // additional call to catch-all
	};

	// register catch all.
	this.socket.on("*", (notification, payload) => {
		if (notification !== "*") {
			notificationHandler(notification, payload);
		}
	});

	// Public Methods
	this.setNotificationCallback = (callback) => {
		notificationHandler = callback;
	};

	this.sendNotification = (notification, payload = {}) => {
		this.socket.emit(notification, payload);
	};
};

