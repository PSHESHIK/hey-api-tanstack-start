# Basic example

A TanStack Start app that lists and adds pets through generated server functions and TanStack Query, and shows changes live.

![The app: a dog and a cat as cards, a form for adding a pet, and a list of latest changes](screenshot.png)

The calls to the generated code are all in [`src/routes/index.tsx`](src/routes/index.tsx).

Run this in the repository root first, to build the plugin:

```sh
npm install
```

Then, in this folder:

```sh
npm install
npm run generate
npm run api   # keep it running, and use a second terminal for the next one
npm run dev
```

Open http://localhost:3000. The stand-in API only answers requests with a secret token. The token stays on the server, which you can confirm in your browser's network tab.
