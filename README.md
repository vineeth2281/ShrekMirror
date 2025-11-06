# ShrekMirror

[![GitHub](https://img.shields.io/github/license/vineeth2281/ShrekMirror)](https://github.com/vineeth2281/ShrekMirror)
[![GitHub repo](https://img.shields.io/badge/GitHub-ShrekMirror-blue)](https://github.com/vineeth2281/ShrekMirror)

A smart mirror application framework that transforms your display into an interactive information center. ShrekMirror allows you to create a personalized smart mirror experience with customizable modules and components.

**Repository:** [https://github.com/vineeth2281/ShrekMirror](https://github.com/vineeth2281/ShrekMirror)

## Table of Contents

- [Features](#features)
- [Installation](#installation)
- [Raspberry Pi 5 Setup](#raspberry-pi-5-setup)
- [Configuration](#configuration)
- [Adding Service Modules](#adding-service-modules)
- [Running ShrekMirror](#running-shrekmirror)
- [Module Development](#module-development)
- [Troubleshooting](#troubleshooting)
- [Contributing](#contributing)
- [License](#license)

## Features

- 🎨 Modular architecture with customizable components
- 🌐 Web-based interface accessible from any device
- 🔌 Easy module installation and configuration
- 📱 Responsive design for various screen sizes
- 🎭 Animated component transitions
- 🌍 Multi-language support
- 🔒 Secure configuration management
- ⚡ Optimized for Raspberry Pi 5

## Installation

### Prerequisites

- Node.js (v18 or higher recommended)
- npm (comes with Node.js)
- Git

### Basic Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/vineeth2281/ShrekMirror.git
   cd Shrek_Mirror
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Create the service_modules directory (if it doesn't exist):**
   ```bash
   mkdir -p service_modules
   ```
   
   **Note:** The `service_modules` folder is where you'll install third-party modules or create custom modules. This folder may not be included in the repository and needs to be created manually.

4. **Copy the sample configuration:**
   ```bash
   cp config/config.js.sample config/config.js
   ```

5. **Edit the configuration file:**
   ```bash
   nano config/config.js
   ```

6. **Start ShrekMirror:**
   ```bash
   npm start
   ```

   The application will be available at `http://localhost:8080`

## Raspberry Pi 5 Setup

### System Requirements

- Raspberry Pi 5 (4GB RAM minimum, 8GB recommended)
- MicroSD card (32GB+ recommended, Class 10 or better)
- Power supply (5V 5A USB-C recommended)
- Display (HDMI or DSI)
- Optional: Touchscreen overlay

### Step-by-Step Raspberry Pi 5 Installation

#### 1. Install Raspberry Pi OS

1. Download [Raspberry Pi Imager](https://www.raspberrypi.com/software/)
2. Flash Raspberry Pi OS (64-bit) to your microSD card
3. Enable SSH and configure WiFi during imaging (or use ethernet)

#### 2. Initial System Setup

```bash
# Update system packages
sudo apt update && sudo apt upgrade -y

# Install Node.js (using NodeSource repository)
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs

# Verify installation
node --version
npm --version
```

#### 3. Install Additional Dependencies

```bash
# Install build tools and dependencies
sudo apt install -y git python3-pip build-essential

# Install Chromium for Electron (if using client mode)
sudo apt install -y chromium-browser
```

#### 4. Clone and Setup ShrekMirror

```bash
# Navigate to home directory
cd ~

# Clone the repository
git clone https://github.com/vineeth2281/ShrekMirror.git ShrekMirror
cd ShrekMirror

# Install dependencies
npm install

# Create service_modules directory (required for installing modules)
mkdir -p service_modules
```

#### 5. Configure ShrekMirror

```bash
# Copy sample configuration
cp config/config.js.sample config/config.js

# Edit configuration
nano config/config.js
```

#### 6. Set Up Auto-Start (Optional)

Create a systemd service for automatic startup:

```bash
sudo nano /etc/systemd/system/shrekmirror.service
```

Add the following content:

```ini
[Unit]
Description=ShrekMirror Smart Mirror
After=network.target

[Service]
Type=simple
User=pi
WorkingDirectory=/home/pi/ShrekMirror
ExecStart=/usr/bin/node standalone_server/server_entry.js
Restart=always
RestartSec=10
StandardOutput=syslog
StandardError=syslog
SyslogIdentifier=shrekmirror

[Install]
WantedBy=multi-user.target
```

Enable and start the service:

```bash
sudo systemctl daemon-reload
sudo systemctl enable shrekmirror.service
sudo systemctl start shrekmirror.service
```

Check status:
```bash
sudo systemctl status shrekmirror.service
```

#### 7. Configure Display (Optional - for Kiosk Mode)

If you want ShrekMirror to start automatically in fullscreen:

```bash
# Install unclutter to hide mouse cursor
sudo apt install -y unclutter

# Install xdotool for window management
sudo apt install -y xdotool
```

Add to `~/.config/lxsession/LXDE-pi/autostart`:

```bash
@xset s off
@xset -dpms
@xset s noblank
@unclutter -idle 0.5 -root
@chromium-browser --kiosk --disable-infobars http://localhost:8080
```

#### 8. Performance Optimization for Raspberry Pi 5

```bash
# Increase GPU memory split (for better performance)
sudo nano /boot/firmware/config.txt
```

Add or modify:
```
gpu_mem=128
```

Reboot:
```bash
sudo reboot
```

## Configuration

### Basic Configuration

Edit `config/config.js` to customize your ShrekMirror:

```javascript
let config = {
    address: "localhost",        // Server address
    port: 8080,                  // Server port
    basePath: "/",               // Base path
    ipWhitelist: ["127.0.0.1", "::ffff:127.0.0.1", "::1"],  // Allowed IPs
    
    language: "en",              // Language
    timeFormat: 24,              // 12 or 24 hour format
    units: "metric",             // "metric" or "imperial"
    
    modules: [
        {
            module: "helloworld",
            position: "top_center",
            config: {
                text: "Welcome to ShrekMirror"
            }
        }
    ]
};
```

### Module Positions

Available positions for modules:
- `top_bar`
- `top_left`
- `top_center`
- `top_right`
- `upper_third`
- `middle_center`
- `lower_third`
- `bottom_left`
- `bottom_center`
- `bottom_right`
- `bottom_bar`
- `fullscreen_above`
- `fullscreen_below`

## Adding Service Modules

### Method 1: Installing Third-Party Modules

**Note:** If the `service_modules` folder doesn't exist, create it first:
```bash
mkdir -p ~/ShrekMirror/service_modules
```

1. **Navigate to the service_modules directory:**
   ```bash
   cd ~/ShrekMirror/service_modules
   ```

2. **Clone the module repository:**
   ```bash
   git clone <module-repository-url>
   ```

   Example:
   ```bash
   git clone https://github.com/user/MMM-Weather.git
   ```

3. **Install module dependencies (if required):**
   ```bash
   cd MMM-Weather
   npm install
   cd ..
   ```

4. **Add the module to your configuration:**
   
   Edit `config/config.js`:
   ```javascript
   modules: [
       {
           module: "MMM-Weather",
           position: "top_right",
           config: {
               location: "New York",
               locationID: "5128581",
               appid: "YOUR_API_KEY"
           }
       }
   ]
   ```

5. **Restart ShrekMirror:**
   ```bash
   # If running as service
   sudo systemctl restart shrekmirror.service
   
   # If running manually
   npm start
   ```

### Method 2: Creating Custom Modules

**Note:** If the `service_modules` folder doesn't exist, create it first:
```bash
mkdir -p ~/ShrekMirror/service_modules
```

1. **Create a module directory:**
   ```bash
   cd ~/ShrekMirror/service_modules
   mkdir MyCustomModule
   cd MyCustomModule
   ```

2. **Create the module file:**
   ```bash
   nano MyCustomModule.js
   ```

3. **Basic module structure:**
   ```javascript
   Module.register("MyCustomModule", {
       defaults: {
           text: "Hello from my custom module!"
       },
       
       start: function() {
           Log.info("Starting MyCustomModule");
           this.updateDom();
       },
       
       getDom: function() {
           const wrapper = document.createElement("div");
           wrapper.innerHTML = this.config.text;
           return wrapper;
       },
       
       notificationReceived: function(notification, payload, sender) {
           if (notification === "DOM_OBJECTS_CREATED") {
               this.updateDom();
           }
       }
   });
   ```

4. **Add to configuration:**
   ```javascript
   modules: [
       {
           module: "MyCustomModule",
           position: "middle_center",
           config: {
               text: "Custom module is working!"
           }
       }
   ]
   ```

### Method 3: Using Default Modules

**Important:** Default modules are expected to be in `service_modules/default/` directory. If you don't have default modules, you can:

1. **Install default modules from the original MagicMirror repository:**
   ```bash
   cd ~/ShrekMirror/service_modules
   git clone https://github.com/MagicMirrorOrg/MagicMirror.git temp
   cp -r temp/modules/default .
   rm -rf temp
   ```

2. **Or create your own modules** using the methods described above.

Common default modules include:

- `alert` - Display alerts and notifications
- `clock` - Display current time
- `calendar` - Show calendar events
- `compliments` - Display compliments
- `helloworld` - Simple hello world module
- `newsfeed` - Display news feeds
- `updatenotification` - Show update notifications
- `weather` - Display weather information

Example configuration:
```javascript
modules: [
    {
        module: "clock",
        position: "top_left",
        config: {
            displaySeconds: true,
            showPeriod: true
        }
    },
    {
        module: "weather",
        position: "top_right",
        config: {
            weatherProvider: "openweathermap",
            type: "current",
            location: "New York",
            appid: "YOUR_API_KEY"
        }
    }
]
```

## Running ShrekMirror

### Development Mode

```bash
npm start
```

### Production Mode (Server Only)

```bash
node standalone_server/server_entry.js
```

### Client Mode (Standalone Client)

```bash
node standalone_client/client_entry.js --address 192.168.1.10 --port 8080
```

### Using Electron (Desktop Application)

```bash
npm run electron
```

## Module Development

### Module API

Modules can implement the following methods:

- `start()` - Called when the module is started
- `getDom()` - Returns the DOM element for the module
- `getHeader()` - Returns the header text
- `getTemplate()` - Returns the template string
- `getTemplateData()` - Returns data for the template
- `notificationReceived(notification, payload, sender)` - Called when a notification is received
- `socketNotificationReceived(notification, payload)` - Called when a socket notification is received
- `suspend()` - Called when the module should be suspended
- `resume()` - Called when the module should be resumed

### Module Configuration

Modules can define default configuration:

```javascript
Module.register("MyModule", {
    defaults: {
        updateInterval: 1000,
        text: "Default text"
    },
    
    start: function() {
        // Access configuration via this.config
        Log.info("Update interval: " + this.config.updateInterval);
    }
});
```

### Sending Notifications

Modules can send notifications to other modules:

```javascript
this.sendNotification("MY_NOTIFICATION", { data: "value" });
```

### Node Helper (Backend Processing)

For modules that need backend processing, create a `node_helper.js`:

```javascript
const NodeHelper = require("node_helper");

module.exports = NodeHelper.create({
    start: function() {
        Log.info("Starting node helper for MyModule");
    },
    
    socketNotificationReceived: function(notification, payload) {
        if (notification === "GET_DATA") {
            // Process data
            this.sendSocketNotification("DATA_RECEIVED", { data: "processed" });
        }
    }
});
```

## Troubleshooting

### Common Issues

#### Module Not Loading

1. **Ensure the `service_modules` folder exists:**
   ```bash
   mkdir -p service_modules
   ```

2. Check module name in `config.js` matches the directory name
3. Verify module file exists: `service_modules/ModuleName/ModuleName.js`
4. Check browser console for errors
5. Verify module dependencies are installed

#### Missing Default Modules

If you see errors about missing `service_modules/default/defaultmodules.js`:

1. **Create the service_modules directory structure:**
   ```bash
   mkdir -p service_modules/default
   ```

2. **Install default modules from MagicMirror (if needed):**
   ```bash
   cd service_modules
   git clone https://github.com/MagicMirrorOrg/MagicMirror.git temp
   cp -r temp/modules/default .
   rm -rf temp
   ```

   **Note:** You may need to adapt these modules to work with ShrekMirror's refactored API.

#### Server Won't Start

1. Check if port 8080 is already in use:
   ```bash
   sudo lsof -i :8080
   ```

2. Verify Node.js version:
   ```bash
   node --version
   ```

3. Check configuration syntax:
   ```bash
   node --run config:check
   ```

#### Display Issues on Raspberry Pi

1. Check display configuration:
   ```bash
   sudo raspi-config
   # Navigate to Advanced Options > Resolution
   ```

2. Verify GPU memory allocation in `/boot/firmware/config.txt`

3. Check if Chromium is installed:
   ```bash
   chromium-browser --version
   ```

#### Performance Issues

1. Reduce number of active modules
2. Increase update intervals for modules
3. Disable animations for better performance
4. Use hardware acceleration (already enabled by default on Pi 5)

### Logs

View application logs:

```bash
# If running as service
sudo journalctl -u shrekmirror.service -f

# If running manually, logs appear in console
```

### Getting Help

- Check the [Issues](https://github.com/vineeth2281/ShrekMirror/issues) page
- Review module-specific documentation
- Check browser console for JavaScript errors
- Review server logs for backend issues

## Contributing

Contributions are welcome! Please follow these steps:

1. Fork the [repository](https://github.com/vineeth2281/ShrekMirror)
2. Create a feature branch (`git checkout -b feature/AmazingFeature`)
3. Commit your changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the branch (`git push origin feature/AmazingFeature`)
5. Open a [Pull Request](https://github.com/vineeth2281/ShrekMirror/pulls)

## License

See [LICENSE.md](LICENSE.md) for details.

## Acknowledgments

- Built on the foundation of modular architecture
- Inspired by the smart mirror community
- Thanks to all contributors and module developers

---

**Note:** This is a refactored version of the original project. For module compatibility, ensure modules are updated to use the new API if needed.

