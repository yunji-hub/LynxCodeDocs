// Reuse the Mac packaging pipeline with an independent ARM64 staging directory.
process.argv.push('--arm64');
await import('./build-mac-x64.mjs');
