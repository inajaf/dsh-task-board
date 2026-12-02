# Contributing

- Keep the Host plugin plain ESM under `host/`; the client is a single `client.js` loaded by the
  DeepSeek Harness module loader.
- Run `npm test` and `npm run pack:check` before opening a pull request.
- A change to the task brief must stay within the bounded budget tested in `host/selftest.mjs`.
- Do not add build steps, network services, or a second source of truth for task state.
- Keep public screenshots on fictional sample data; never commit a real workspace path, task or
  personal project name.

A pull request should describe the user-visible behaviour, the verification command and its output,
and any compatibility limit. The maintainer reviews changes independently before landing.
