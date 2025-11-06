const applicationController = require("../js/application_controller");
const Logger = require("../js/logger");

applicationController.start().then((configuration) => {
	const serverAddress = configuration.address ? configuration.address : "localhost";
	const protocolType = configuration.useHttps ? "https" : "http";
	Logger.info(`\n>>>   Ready to go! Please point your browser to: ${protocolType}://${serverAddress}:${global.displayPort || configuration.port}   <<<`);
});

