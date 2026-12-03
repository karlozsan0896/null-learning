import {build} from 'vite';
import {execFileSync} from 'node:child_process';
execFileSync(process.execPath,['scripts/prepare-python-runtime.mjs'],{stdio:'inherit'});
process.env.NULL_BASE_PATH='/null-learning/';
await build({build:{outDir:'dist-pages'}});
execFileSync(process.execPath,['scripts/build-sw.mjs','dist-pages'],{stdio:'inherit'});
