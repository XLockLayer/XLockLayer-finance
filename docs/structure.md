# Folder map

```text
.
├── index.html, vite.config.ts, tsconfig.json, package.json   the website project
├── src/                website source
│   ├── app/            the application pages under /app
│   ├── brand/          geometry of the mark, used to draw it
│   ├── chain/          reading, wallet connection, transactions
│   ├── config/         contract address, links, network, wallets
│   ├── contract/       ABI, constants and error texts of the contract
│   ├── docs/           the /docs page
│   ├── film/           the 3D scene of the front page
│   ├── lib/            formatting, validation, lists, statistics
│   ├── proof/          certificates, social picture, Pages Function code
│   ├── styles/         colours and styles
│   ├── test/           unit tests of the website
│   └── ui/             shared components and the front page
├── functions/          Cloudflare Pages routes (/proof, /api)
├── public/             headers, routes, icons, artwork, wallet logos, font license
├── brand/              brand mark, copied into the build
├── contracts/          XLock.sol, its tests and Hardhat config
├── notifier/           Telegram alert Worker, its tests and wrangler config
└── docs/               architecture, checking a lock, this map
```

The website stays at the root. `contracts/` and `notifier/` each have their own `package.json` and
dependencies.
