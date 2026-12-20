# Package manager

This project uses **yarn** exclusively. Never use `npm` or `pnpm`.

- Install dependencies: `yarn install`
- Add a package: `yarn add <package>` (dev dependency: `yarn add -D <package>`)
- Remove a package: `yarn remove <package>`

Never run `npm install`/`npm i`, and never generate or commit a `package-lock.json`
or `pnpm-lock.yaml`. If one appears, delete it and re-run `yarn install`.
