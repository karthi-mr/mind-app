COMPOSE      := docker compose
COMPOSE_DEV  := docker compose -f docker-compose.yml -f docker-compose.dev.yml
BACKUP_DIR   := backups
# A throwaway copy of the production stack with its own containers and volumes, so checking a
# clean build never touches the data in the main "mindforge" stack.
VERIFY       := BACKUP_LOCATION=throwaway-backups docker compose -p mindforge-verify
VERIFY_PORT  ?= 8099

.PHONY: help env up dev down logs migrate test test-backend test-frontend lint version-check seed backup-db restore-db backup-now restore-uploads cleanup-uploads set-password reset-two-step admin verify-clean verify-down e2e audit

help:
	@grep -E '^[a-z-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  %-14s %s\n", $$1, $$2}'

env: ## Create .env from .env.example with a random JWT secret (if .env is missing)
	@mkdir -p $(BACKUP_DIR)
	@test -f .env || (sed "s/^JWT_SECRET=.*/JWT_SECRET=$$(openssl rand -hex 32)/" .env.example > .env && echo "created .env")

up: env ## Build and start the production stack (http://localhost:$$APP_PORT)
	$(COMPOSE) up --build -d

dev: env ## Start the dev stack (Vite HMR + uvicorn --reload)
	$(COMPOSE_DEV) up --build

down: ## Stop all containers
	$(COMPOSE) down

logs: ## Follow logs
	$(COMPOSE) logs -f --tail=100

migrate: ## Run Alembic migrations
	$(COMPOSE) run --rm backend alembic upgrade head

test: test-backend test-frontend ## Run all tests in Docker

test-backend:
	$(COMPOSE_DEV) run --rm --build backend pytest -q

test-frontend:
	$(COMPOSE_DEV) run --rm --build --no-deps frontend npm test

lint: version-check ## ruff + mypy + eslint + prettier (and matching version numbers)
	$(COMPOSE_DEV) run --rm --no-deps --entrypoint "" backend sh -c "ruff check . && ruff format --check . && mypy app"
	$(COMPOSE_DEV) run --rm --no-deps frontend sh -c "npm run lint && npm run typecheck"

version-check: ## Check the frontend and backend carry the same version number
	@fe=$$(sed -n 's/^  "version": "\(.*\)",$$/\1/p' frontend/package.json); \
	be=$$(sed -n 's/^version = "\(.*\)"$$/\1/p' backend/pyproject.toml); \
	if [ "$$fe" != "$$be" ]; then echo "Version mismatch: frontend $$fe, backend $$be"; exit 1; fi; \
	echo "Version $$fe"

seed: ## Create a demo user (demo@example.com / demo-password)
	$(COMPOSE) run --rm backend python -m scripts.seed

backup-db: ## Dump the database to ./backups
	@mkdir -p $(BACKUP_DIR)
	$(COMPOSE) exec -T db sh -c 'pg_dump -U "$$POSTGRES_USER" -d "$$POSTGRES_DB" --format=custom' \
		> $(BACKUP_DIR)/mindforge-$$(date +%Y%m%d-%H%M%S).dump
	@ls -1t $(BACKUP_DIR) | head -1

restore-db: ## Replace the database with a backup: make restore-db FILE=backups/<name>.dump (asks first)
	@test -n "$(FILE)" || { echo "Usage: make restore-db FILE=backups/<name>.dump"; exit 1; }
	@test -f "$(FILE)" || { echo "No such file: $(FILE)"; exit 1; }
	@printf "This replaces ALL accounts and maps with the contents of %s. Type 'restore' to go on: " "$(FILE)"; \
		read answer; [ "$$answer" = "restore" ] || { echo "Cancelled."; exit 1; }
	$(COMPOSE) stop backend
	$(COMPOSE) exec -T db sh -c 'pg_restore -U "$$POSTGRES_USER" -d "$$POSTGRES_DB" --clean --if-exists --no-owner' < $(FILE)
	$(COMPOSE) start backend
	@echo "Restored $(FILE)."

backup-now: ## Back up the database and uploads to ./backups/auto now (also happens by itself every day)
	$(COMPOSE) exec -T backup sh /backup.sh once

restore-uploads: ## Put uploaded files back from a backup: make restore-uploads FILE=backups/auto/uploads-<time>.tar.gz
	@test -n "$(FILE)" || { echo "Usage: make restore-uploads FILE=backups/auto/uploads-<time>.tar.gz"; exit 1; }
	@test -f "$(FILE)" || { echo "No such file: $(FILE)"; exit 1; }
	$(COMPOSE) exec -T backend tar -xzf - -C /data/uploads --no-overwrite-dir < $(FILE)
	@echo "Restored the files in $(FILE); files added since then were left alone."

reset-two-step: ## Turn two-step sign-in off for someone who lost their phone and recovery codes: make reset-two-step EMAIL=you@example.com
	@test -n "$(EMAIL)" || { echo "Usage: make reset-two-step EMAIL=you@example.com"; exit 1; }
	$(COMPOSE) exec backend python -m app.cli reset-two-step --email "$(EMAIL)"

admin: ## Make an account an administrator: make admin EMAIL=you@example.com (REVOKE=1 to undo)
	@test -n "$(EMAIL)" || { echo "Usage: make admin EMAIL=you@example.com [REVOKE=1]"; exit 1; }
	$(COMPOSE) exec backend python -m app.cli admin --email "$(EMAIL)" $(if $(REVOKE),--revoke,)

set-password: ## Set a new password for an account: make set-password EMAIL=you@example.com (asks for it; signs it out everywhere)
	@test -n "$(EMAIL)" || { echo "Usage: make set-password EMAIL=you@example.com"; exit 1; }
	$(COMPOSE) exec backend python -m app.cli set-password --email "$(EMAIL)"

cleanup-uploads: ## Delete uploads no map refers to any more (older than 7 days; also runs daily)
	$(COMPOSE) exec backend python -m app.cli cleanup-uploads

verify-clean: env ## Build and start a separate, empty copy of the app and check it works (your data is untouched; KEEP=1 leaves it running)
	@$(VERIFY) down -v --remove-orphans >/dev/null 2>&1 || true
	@set -e; \
	if [ -z "$(KEEP)" ]; then trap '$(VERIFY) down -v --remove-orphans >/dev/null 2>&1' EXIT; fi; \
	APP_PORT=$(VERIFY_PORT) $(VERIFY) up --build -d --wait; \
	curl -fsS http://localhost:$(VERIFY_PORT)/api/health; echo; \
	curl -fsS -o /dev/null http://localhost:$(VERIFY_PORT)/; \
	echo "Clean build OK on http://localhost:$(VERIFY_PORT)"; \
	if [ -n "$(KEEP)" ]; then echo "Still running: stop it with 'make verify-down'"; fi

verify-down: ## Stop and delete the throwaway copy started by verify-clean
	$(VERIFY) down -v --remove-orphans

# The ignored entry: see .github/workflows/security.yml.
audit: ## Look for packages with known security holes (also runs weekly on GitHub)
	cd frontend && npm audit --omit=dev
	docker run --rm -v "$(CURDIR)/backend:/src:ro" python:3.12-slim sh -c "pip install -q --root-user-action=ignore pip-audit && cp -r /src /tmp/b && pip-audit --ignore-vuln GHSA-rr9w-vmjp-9cg9 /tmp/b"

e2e: env ## Browser tests (Playwright + axe) against a separate, empty copy of the app; your data is untouched
	@$(VERIFY) down -v --remove-orphans >/dev/null 2>&1 || true
	@set -e; \
	trap '$(VERIFY) down -v --remove-orphans >/dev/null 2>&1' EXIT; \
	AUTH_RATE_LIMIT_PER_MINUTE=1000 APP_PORT=$(VERIFY_PORT) $(VERIFY) up --build -d --wait; \
	docker run --rm --ipc=host --network container:mindforge-verify-frontend-1 \
		-e E2E_BASE_URL=http://localhost -e CI=1 \
		-v "$(CURDIR)/frontend:/work" -v mindforge-e2e-node-modules:/work/node_modules -w /work \
		mcr.microsoft.com/playwright:v1.66.1-noble \
		sh -c "npm ci --no-audit --no-fund --loglevel=error && npx playwright test -c e2e/playwright.config.ts"
