# LegacyLens task runner (macOS/Linux). Windows: use ./tasks.ps1 <target> — keep both in sync.
.PHONY: up down logs seed test lint demo check unverify reset prod prod-down

up:        ## Start Neo4j, backend and frontend
	docker compose up -d --build
	@echo "Frontend: http://localhost:5173  API: http://localhost:8000/api/health  Neo4j: http://localhost:7474"

down:      ## Stop everything (keeps data)
	docker compose down

logs:
	docker compose logs -f --tail=100

seed:      ## Generate dataset and (re)load Neo4j — idempotent, ~10 s
	docker compose exec -T -w /data-src backend python seed.py

test:      ## Seed, then run data + backend + frontend tests
	$(MAKE) seed
	docker compose exec -T -w /data-src backend pytest -q
	docker compose exec -T backend pytest -q
	docker compose exec -T frontend npm test

lint:
	docker compose exec -T -w /data-src backend ruff check .
	docker compose exec backend ruff check .
	docker compose exec frontend npm run lint
	docker compose exec frontend npm run typecheck

demo:      ## Clean demo state: reseed, restart the API (fresh caches + warm-up), check the demo
	$(MAKE) seed
	docker compose restart backend
	docker compose exec -T backend python -m scripts.demo_check --wait
	@echo "Open http://localhost:5173/?fresh  (starts at Connect)"

check:     ## Walk the demo script and time the BUILD_PLAN 14 targets, without reseeding
	docker compose exec -T backend python -m scripts.demo_check

unverify:  ## Between rehearsals: undo expert verifications (D-078), restart for fresh caches
	docker compose exec -T backend python -m scripts.unverify
	docker compose restart backend

reset:     ## Stop and DELETE all Neo4j data
	docker compose down -v

prod:      ## Build and run the production images (needs backend/prod.env), at http://localhost:8080
	docker compose -f docker-compose.prod.yml up -d --build
	@echo "Production build: http://localhost:8080"

prod-down: ## Stop the production images
	docker compose -f docker-compose.prod.yml down
