# Press O'Clock - Frontend

The Press O'Clock web interface: users read the mails ingested by the backend and ask questions about them, which the backend answers with its RAG system. Superusers also manage user accounts. The interface is in Spanish.

The frontend is built with [Vite](https://vitejs.dev/), [React](https://reactjs.org/), [TypeScript](https://www.typescriptlang.org/), [TanStack Query](https://tanstack.com/query), [TanStack Router](https://tanstack.com/router) and [Tailwind CSS](https://tailwindcss.com/).

## Requirements

- [Bun](https://bun.sh/) (recommended) or [Node.js](https://nodejs.org/)

## Quick Start

```bash
bun install
bun run dev
```

* Then open your browser at http://localhost:5173/.

Notice that this live server is not running inside Docker, it's for local development, and that is the recommended workflow. Once you are happy with your frontend, you can build the frontend Docker image and start it, to test it in a production-like environment. But building the image at every change will not be as productive as running the local development server with live reload.

Check the file `package.json` to see other available options.

## Generate Client

### Automatically

From the top level project directory, run the script:

```bash
bash ./scripts/generate-client.sh
```

The script always reads `backend/tests/test.env` instead of the real `.env`, so it works without real API keys. That file sets `ENVIRONMENT=local`, so the generated client also includes `PrivateService`, which the end-to-end tests use. The `generate-frontend-sdk` pre-commit hook runs the same script. Variables exported in your terminal still take precedence over `test.env`: do not export `ENVIRONMENT` with another value when you generate the client.

Commit the changes.

### Manually

* Start the Docker Compose stack.

* Download the OpenAPI JSON file from `http://localhost/api/openapi.json` and copy it to a new file `openapi.json` at the root of the `frontend` directory. The stack must run with `ENVIRONMENT=local`: otherwise the schema has no `/private` routes and the client loses `PrivateService`.

* To generate the frontend client, run:

```bash
bun run generate-client
```

* Commit the changes.

Notice that everytime the backend changes (changing the OpenAPI schema), you should follow these steps again to update the frontend client.

## Using a Remote API

If you want to use a remote API, you can set the environment variable `VITE_API_URL` to the URL of the remote API. For example, you can set it in the `frontend/.env` file:

```env
VITE_API_URL=https://api.my-domain.example.com
```

Then, when you run the frontend, it will use that URL as the base URL for the API.

## Code Structure

The frontend code is structured as follows:

* `frontend/src` - The main frontend code.
* `frontend/src/assets` - Static assets.
* `frontend/src/client` - The generated OpenAPI client.
* `frontend/src/components` -  The different components of the frontend.
* `frontend/src/hooks` - Custom hooks.
* `frontend/src/routes` - The different routes of the frontend which include the pages.

## End-to-End Testing with Playwright

Run the end-to-end tests from the repository root with:

```bash
bash scripts/test-e2e.sh
# Arguments are passed to Playwright, for example:
bash scripts/test-e2e.sh --ui
bash scripts/test-e2e.sh tests/login.spec.ts
```

The HTML report is not opened automatically. After a run, open it from `frontend/` with `bunx playwright show-report`. It includes the trace of every failed test.

`bun run test` calls the same script and also passes its arguments to Playwright (for example `bun run test --ui`). Do not run `bunx playwright test` directly: it does not start the test database.

**How they are isolated from the real `.env`:**

* `scripts/test-e2e.sh` starts the disposable database (`db-test`) and a MailCatcher from `compose.test.yml` (profile `e2e`), and removes them when the tests finish.
* `playwright.config.ts` starts its own backend on port `8001` and its own Vite on port `5174`. It never reuses a server it did not start: if one of those ports is already in use, the run stops with an error. The backend reads `backend/tests/test.env` through `TEST_ENV_FILE`.
* Before running the migrations, `backend/scripts/prestart-e2e.sh` aborts if the database is not a local one ending in `_test`, with the same guard as the backend tests.
* `frontend/tests/config.ts` reads the superuser credentials from `backend/tests/test.env`.

The end-to-end tests share the test database with the backend tests: do not run both suites at the same time.

**Writing a new test:**

* Each test creates its own random user and data. The suite runs in parallel (`fullyParallel`), and a normal user only sees their own mails and questions, so tests do not see each other's data.
* Seed data through the `/private` endpoints (`createRandomUser`, `createMail` and `createQuestion` in `tests/utils/privateApi.ts`). Use the UI only for the flow the test is checking.
* The superuser from `backend/tests/test.env` is shared by all tests: log in with it, but never change its password or its data.
* Locate form fields with `getByLabel`. Use `getByRole` with the accessible name when the label has decorative content (the `*` of required fields in the admin forms), and `exact: true` when a name is part of another one (`Contraseña` and `Confirmar contraseña`).
* Keep each test's assertions in the test itself, with `expect` (`toHaveURL`, `toBeVisible`...).
* No test calls OpenAI or TypeSafe: responses that depend on them, like the RAG answer (`POST /api/questions/`), are mocked in the browser with Playwright's `page.route`.

### Pending work

* **CI:** the `Playwright Tests` workflow and the `playwright` service in `compose.override.yml` still use the old setup with the real `.env`. The workflow only runs when triggered manually from GitHub Actions, and the service only starts with `--profile e2e`.

* **`.env` in CI:** `.github/workflows/playwright.yml` does not create a `.env` file, and `compose.yml` does not start without one.
* **Re-enable the workflow:** add the `pull_request` trigger back to `.github/workflows/playwright.yml`, and use `main` if you add a `push` trigger.

For more information on writing and running Playwright tests, refer to the official [Playwright documentation](https://playwright.dev/docs/intro).
