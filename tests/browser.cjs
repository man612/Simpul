const { chromium } = require('playwright');

const args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const executablePath = process.env.SIMPUL_CHROMIUM_EXECUTABLE || undefined;

function launchBrowser() {
  return chromium.launch({ executablePath, args, headless: true });
}

module.exports = { launchBrowser, args, executablePath };
