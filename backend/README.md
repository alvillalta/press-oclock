# FastAPI Project - Backend

## Fast Run

- cd backend
- uv sync
- .venv\Scripts\Activate.ps1
- python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000

Para funcionalidad con Make en desarrollo, abrir segunda terminal a la vez que Uvicorn reload:

- ngrok http 8000 

## Requirements

* [Docker](https://www.docker.com/).
* [uv](https://docs.astral.sh/uv/) for Python package and environment management.

## Docker Compose

Start the local development environment with Docker Compose following the guide in [../development.md](../development.md).

## General Workflow

By default, the dependencies are managed with [uv](https://docs.astral.sh/uv/), go there and install it.

From `./backend/` you can install all the dependencies with:

```console
$ uv sync
```

Then you can activate the virtual environment with:

```console
$ source .venv/bin/activate
```

Make sure your editor is using the correct Python virtual environment, with the interpreter at `backend/.venv/bin/python`.

Modify or add SQLModel models for data and SQL tables in `./backend/app/models.py`, API endpoints in `./backend/app/api/`, CRUD (Create, Read, Update, Delete) utils in `./backend/app/crud.py`.

## VS Code

There are already configurations in place to run the backend through the VS Code debugger, so that you can use breakpoints, pause and explore variables, etc.

You can also run the tests through the VS Code Python tests tab, choosing Pytest and the `backend` folder, but only while the test database is running (see [Backend tests](#backend-tests)). Without it, the tests stop with a message telling you how to start it.

## Docker Compose Override

During development, you can change Docker Compose settings that will only affect the local development environment in the file `compose.override.yml`.

The changes to that file only affect the local development environment, not the production environment. So, you can add "temporary" changes that help the development workflow.

For example, the directory with the backend code is synchronized in the Docker container, copying the code you change live to the directory inside the container. That allows you to test your changes right away, without having to build the Docker image again. It should only be done during development, for production, you should build the Docker image with a recent version of the backend code. But during development, it allows you to iterate very fast.

There is also a command override that runs `fastapi run --reload` instead of the default `fastapi run`. It starts a single server process (instead of multiple, as would be for production) and reloads the process whenever the code changes. Have in mind that if you have a syntax error and save the Python file, it will break and exit, and the container will stop. After that, you can restart the container by fixing the error and running again:

```console
$ docker compose watch
```

There is also a commented out `command` override, you can uncomment it and comment the default one. It makes the backend container run a process that does "nothing", but keeps the container alive. That allows you to get inside your running container and execute commands inside, for example a Python interpreter to test installed dependencies, or start the development server that reloads when it detects changes.

To get inside the container with a `bash` session you can start the stack with:

```console
$ docker compose watch
```

and then in another terminal, `exec` inside the running container:

```console
$ docker compose exec backend bash
```

You should see an output like:

```console
root@7f2607af31c3:/app#
```

that means that you are in a `bash` session inside your container, as a `root` user, under the `/app` directory, this directory has another directory called "app" inside, that's where your code lives inside the container: `/app/app`.

There you can use the `fastapi run --reload` command to run the debug live reloading server.

```console
$ fastapi run --reload app/main.py
```

...it will look like:

```console
root@7f2607af31c3:/app# fastapi run --reload app/main.py
```

and then hit enter. That runs the live reloading server that auto reloads when it detects code changes.

Nevertheless, if it doesn't detect a change but a syntax error, it will just stop with an error. But as the container is still alive and you are in a Bash session, you can quickly restart it after fixing the error, running the same command ("up arrow" and "Enter").

...this previous detail is what makes it useful to have the container alive doing nothing and then, in a Bash session, make it run the live reload server.

## Backend tests

The tests run with Pytest against a disposable Postgres container, never against the database configured in `.env`. From the repository root, run:

```bash
bash scripts/test.sh
```

That script starts the test database, runs the tests with coverage and removes the database when it finishes, even if the tests fail. It does not pass its arguments to Pytest.

To pass arguments to Pytest, for example to run a single file or test, start the test database yourself from the repository root:

```bash
docker compose -f compose.test.yml up -d --wait
cd backend
uv run pytest
# For example:
uv run pytest tests/rag/test_retrieval.py
uv run pytest -k test_ingest_mail_creates_source_and_chunks
```

When you finish, remove the test database from the repository root:

```bash
docker compose -f compose.test.yml down -v
```

**How they are isolated from the real `.env`:**

* `tests/conftest.py` sets `TEST_ENV_FILE` before importing the app, so the settings are read from `./backend/tests/test.env`. Variables exported in your shell still take precedence over that file: do not export database variables or API keys in the terminal where you run the tests.
* Before touching the database, the tests abort if it is not a local one whose name ends in `_test`, and stop after a few seconds with instructions if it is not running.
* At the start of the run the migrations are applied, every table is emptied and the superuser from `test.env` is created. The tables are emptied again at the end.
* No test can reach OpenAI, TypeSafe, Supabase Storage or send email. A test that tries to fails and asks for a fake, even if the application caught the error.

The backend tests share the test database with the end-to-end tests of the frontend: do not run both suites at the same time.

**Writing a new test:**

* Put it in `./backend/tests/` following the structure of `./backend/app/`: the tests for `app/rag/retrieval.py` go in `tests/rag/test_retrieval.py`, and the tests for an endpoint in `tests/api/routes/`.
* Use the fixtures from `tests/conftest.py`:
  * `db`: a database session of its own for each test.
  * `client`: the FastAPI `TestClient`, shared by the tests of a module.
  * `superuser_token_headers` and `normal_user_token_headers`: authentication headers for the superuser and for the normal user `EMAIL_TEST_USER`.
  * `empty_storage_cleanup_queue`: empties the `StorageCleanup` queue before and after the test, for tests that check what ends up in it.
  * `no_retry_wait`: removes the waits between retries.
* Each test creates its own data with the helpers in `tests/utils/` (`create_random_user`, `create_random_mail`, `random_email`...). Data is not removed between tests, so do not depend on the data of another test or on the order in which they run.
* The superuser and `EMAIL_TEST_USER` are shared by many tests: do not change their email or password. Create a random user for that.
* The test and the API use different sessions. Commit the data the test creates before calling the API, and call `db.expire_all()` before reading what the API wrote.
* Replace external services with the fakes in `tests/utils/fakes.py` (`FakeAttachmentStorage`, `FakeEmbeddingService`, `FakeTriageService`). Patch them where the code uses them, not where they are defined, for example `monkeypatch.setattr("app.services.mail_ingestion_service.MailTriageService", ...)`. If new code calls a provider through a new function, add that function to `EXTERNAL_CLIENT_ENTRY_POINTS` in `tests/conftest.py`.
* To test the code that wraps a provider (for example `EmbeddingService`), patch the function that returns the provider's client inside the test, as `tests/rag/test_embeddings.py` does with `get_embeddings_model`. The test's own patch replaces the block, and the logic of the wrapper still runs.
* To test the ingestion webhook, use `_ingest` in `tests/api/routes/test_mails.py`: it sends the mail and its attachments the same way Make does.
* Mark async tests with `@pytest.mark.anyio`, or with `pytestmark = pytest.mark.anyio` for a whole module.
* The tests are type-checked with mypy in strict mode. A `# type: ignore[arg-type]` to pass a fake needs a comment explaining why.
* Before finishing, check the tests with the same commands as the application code, from the repository root:

```bash
uv run --project backend ruff check backend/tests
uv run --project backend ruff format --check backend/tests
uv run --project backend mypy --config-file backend/pyproject.toml backend/app backend/tests
```

If you use GitHub Actions the tests will run automatically.

### Test Coverage

When the tests are run, a file `htmlcov/index.html` is generated, you can open it in your browser to see the coverage of the tests.

## Migrations

As during local development your app directory is mounted as a volume inside the container, you can also run the migrations with `alembic` commands inside the container and the migration code will be in your app directory (instead of being only inside the container). So you can add it to your git repository.

Make sure you create a "revision" of your models and that you "upgrade" your database with that revision every time you change them. As this is what will update the tables in your database. Otherwise, your application will have errors.

* Start an interactive session in the backend container:

```console
$ docker compose exec backend bash
```

* Alembic is already configured to import your SQLModel models from `./backend/app/models.py`.

* After changing a model (for example, adding a column), inside the container, create a revision, e.g.:

```console
$ alembic revision --autogenerate -m "Add column last_name to User model"
```

* Commit to the git repository the files generated in the alembic directory.

* After creating the revision, run the migration in the database (this is what will actually change the database):

```console
$ alembic upgrade head
```

If you don't want to use migrations at all, uncomment the lines in the file at `./backend/app/core/db.py` that end in:

```python
SQLModel.metadata.create_all(engine)
```

and comment the line in the file `scripts/prestart.sh` that contains:

```console
$ alembic upgrade head
```

If you don't want to start with the default models and want to remove them / modify them, from the beginning, without having any previous revision, you can remove the revision files (`.py` Python files) under `./backend/app/alembic/versions/`. And then create a first migration as described above.

## Email Templates

The email templates are in `./backend/app/email-templates/`. Here, there are two directories: `build` and `src`. The `src` directory contains the source files that are used to build the final email templates. The `build` directory contains the final email templates that are used by the application.

Before continuing, ensure you have the [MJML extension](https://github.com/mjmlio/vscode-mjml) installed in your VS Code.

Once you have the MJML extension installed, you can create a new email template in the `src` directory. After creating the new email template and with the `.mjml` file open in your editor, open the command palette with `Ctrl+Shift+P` and search for `MJML: Export to HTML`. This will convert the `.mjml` file to a `.html` file and now you can save it in the build directory.
