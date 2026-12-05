import { cpSync, existsSync, mkdirSync } from 'node:fs'
import { execSync } from 'node:child_process'
import path from 'node:path'
import type { ForgeConfig } from '@electron-forge/shared-types'

// Runtime-only files needed by the bundled main process (better-sqlite3 is
// external in the Vite build). The Vite plugin's packager ignore rule ships
// only /.vite, so native deps must be copied in explicitly.
const RUNTIME_FILES: Record<string, string[]> = {
  'better-sqlite3': ['lib', 'build', 'package.json'],
  bindings: ['bindings.js', 'package.json'],
  'file-uri-to-path': ['index.js', 'package.json']
}

const config: ForgeConfig = {
  hooks: {
    // `npm test` rebuilds better-sqlite3 for the Node.js ABI, which would
    // otherwise be copied into the package and crash on launch
    // (NODE_MODULE_VERSION mismatch). Always rebuild for Electron first.
    prePackage: async () => {
      execSync('npx electron-rebuild -f -w better-sqlite3', { stdio: 'inherit' })
    },
    packageAfterCopy: async (_forgeConfig, buildPath) => {
      const srcRoot = path.resolve(process.cwd(), 'node_modules')
      const destRoot = path.join(buildPath, 'node_modules')
      for (const [mod, entries] of Object.entries(RUNTIME_FILES)) {
        const src = path.join(srcRoot, mod)
        if (!existsSync(src)) continue
        const dest = path.join(destRoot, mod)
        mkdirSync(dest, { recursive: true })
        for (const entry of entries) {
          cpSync(path.join(src, entry), path.join(dest, entry), { recursive: true })
        }
      }
    }
  },
  packagerConfig: {
    name: 'LiliPOS',
    executableName: 'LiliPOS',
    appCopyright: 'LILI Store',
    asar: true,
    icon: 'assets/icon'
  },
  makers: [
    {
      name: '@electron-forge/maker-squirrel',
      config: {
        name: 'lilipos',
        setupIcon: 'assets/icon.ico',
        noMsi: false
      }
    },
    {
      name: '@electron-forge/maker-zip',
      platforms: ['win32']
    }
  ],
  plugins: [
    {
      name: '@electron-forge/plugin-auto-unpack-natives',
      config: {}
    },
    {
      name: '@electron-forge/plugin-vite',
      config: {
        build: [
          {
            entry: 'src/main/index.ts',
            config: 'vite.main.config.ts',
            target: 'main'
          },
          {
            entry: 'src/preload/index.ts',
            config: 'vite.preload.config.ts',
            target: 'preload'
          }
        ],
        renderer: [
          {
            name: 'main_window',
            config: 'vite.renderer.config.ts'
          }
        ]
      }
    }
  ]
}

export default config
