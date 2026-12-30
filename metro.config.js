const fs = require('fs');
const path = require('path');
// Sentry's wrapper = Expo defaults + debug IDs so release stack traces map to source.
const { getSentryExpoConfig } = require('@sentry/react-native/metro');
const { withNativeWind } = require('nativewind/metro');

const config = getSentryExpoConfig(__dirname);

// Support .wasm imports used by expo-sqlite on web
config.resolver.assetExts.push('wasm');

// Agent worktrees live in .claude/worktrees, each with its own node_modules.
// Crawling them made Metro's watcher time out ("Failed to start watch mode").
// Only the ones inside this checkout: a worktree must still see its own files.
const here = __dirname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const blocked = new RegExp(`^${here}[\\\\/]\\.claude[\\\\/].*`);
const existing = config.resolver.blockList;
config.resolver.blockList = existing
  ? [...(Array.isArray(existing) ? existing : [existing]), blocked]
  : [blocked];

// A worktree borrows node_modules through a link; Metro only follows it to a folder it watches.
const modules = path.join(__dirname, 'node_modules');
const realModules = fs.existsSync(modules) ? fs.realpathSync(modules) : modules;
if (realModules !== modules) config.watchFolders = [...(config.watchFolders ?? []), realModules];

module.exports = withNativeWind(config, { input: './src/global.css' });
