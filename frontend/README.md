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
TEST_ENV_FILE=tests/test.env bash ./scripts/generate-client.sh
```

`TEST_ENV_FILE` makes the backend read `backend/tests/test.env` instead of the real `.env`. That file sets `ENVIRONMENT=local`, so the generated client also includes `PrivateService`, which the end-to-end tests use.

Commit the changes.

### Manually

* Start the Docker Compose stack.

* Download the OpenAPI JSON file from `http://localhost/api/openapi.json` and copy it to a new file `openapi.json` at the root of the `frontend` directory.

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

Do not run them with `bun run test`, `bun run test:ui` or `bunx playwright test` directly: those commands do not start the test database.

**How they are isolated from the real `.env`:**

* `scripts/test-e2e.sh` starts the disposable database (`db-test`) and a MailCatcher from `compose.test.yml` (profile `e2e`), and removes them when the tests finish.
* `playwright.config.ts` starts its own backend on port `8001` and its own Vite on port `5174`, so it never reuses the development servers. The backend reads `backend/tests/test.env` through `TEST_ENV_FILE`.
* Before running the migrations, `backend/scripts/prestart-e2e.sh` aborts if the database is not a local one ending in `_test`, with the same guard as the backend tests.
* `frontend/tests/config.ts` reads the superuser credentials from `backend/tests/test.env`.

The end-to-end tests share the test database with the backend tests: do not run both suites at the same time.

### Pending work

* **CI:** the `Playwright Tests` workflow and the `playwright` service in `compose.override.yml` still use the old setup with the real `.env`. The workflow only runs when triggered manually from GitHub Actions, and the service only starts with `--profile e2e`.
* **Tests for this project's features:** the current tests only cover what the template provides: login, sign up, password recovery, user settings and user administration. There are no tests for mails (`/mails`) or questions yet: they are postponed until those screens are stable. The planned approach is to seed each test's data through new `/private` endpoints (like `createUser` in `tests/utils/privateApi.ts`) and to mock the RAG answer of `POST /api/questions/` with Playwright's `page.route`, so that no test calls OpenAI or TypeSafe.
* **Review against the template:** this project started from commit `38302d7` (2026-05-29) of the [Full Stack FastAPI Template](https://github.com/fastapi/full-stack-fastapi-template). List what has changed upstream in the end-to-end setup since then:

  ```bash
  git remote add template https://github.com/fastapi/full-stack-fastapi-template.git
  git fetch template
  git log --oneline 38302d7..template/master -- frontend/tests frontend/playwright.config.ts frontend/Dockerfile.playwright .github/workflows/playwright.yml compose.override.yml
  ```

* **`.env` in CI:** `.github/workflows/playwright.yml` does not create a `.env` file, and `compose.yml` does not start without one.
* **Re-enable the workflow:** add the `pull_request` trigger back to `.github/workflows/playwright.yml`, and use `main` if you add a `push` trigger.

For more information on writing and running Playwright tests, refer to the official [Playwright documentation](https://playwright.dev/docs/intro).
