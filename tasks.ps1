# LegacyLens task runner for Windows. Usage: ./tasks.ps1 <up|down|logs|seed|test|lint|demo|check|unverify|reset|prod|prod-down>
# Mirrors the Makefile — keep both in sync.
param([Parameter(Position = 0)][string]$Task = "help")
$ErrorActionPreference = "Stop"

function Invoke-Step([string]$Cmd) {
    Write-Host "> $Cmd" -ForegroundColor DarkGray
    # Windows PowerShell 5.1 turns any stderr output of a native command into an error under
    # "Stop" (docker and Python log progress to stderr), so judge success by exit code only.
    $prev = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    Invoke-Expression "$Cmd 2>&1" | ForEach-Object { "$_" }
    $code = $LASTEXITCODE
    $ErrorActionPreference = $prev
    if ($code -ne 0) { throw "Failed ($code): $Cmd" }
}

switch ($Task) {
    "up" {
        Invoke-Step "docker compose up -d --build"
        Write-Host "Frontend: http://localhost:5173  API: http://localhost:8000/api/health  Neo4j: http://localhost:7474"
    }
    "down"  { Invoke-Step "docker compose down" }
    "logs"  { Invoke-Step "docker compose logs -f --tail=100" }
    "seed"  { Invoke-Step "docker compose exec -T -w /data-src backend python seed.py" }
    "test" {
        & $PSCommandPath seed
        Invoke-Step "docker compose exec -T -w /data-src backend pytest -q"
        Invoke-Step "docker compose exec -T backend pytest -q"
        Invoke-Step "docker compose exec -T frontend npm test"
    }
    "lint" {
        Invoke-Step "docker compose exec -T -w /data-src backend ruff check ."
        Invoke-Step "docker compose exec backend ruff check ."
        Invoke-Step "docker compose exec frontend npm run lint"
        Invoke-Step "docker compose exec frontend npm run typecheck"
    }
    "demo" {
        # Clean demo state: reseed, restart the API (fresh caches + warm-up), check the demo.
        & $PSCommandPath seed
        Invoke-Step "docker compose restart backend"
        Invoke-Step "docker compose exec -T backend python -m scripts.demo_check --wait"
        Write-Host "Open http://localhost:5173/?fresh  (starts at Connect)"
    }
    "check" { Invoke-Step "docker compose exec -T backend python -m scripts.demo_check" }
    "unverify" {
        # Between rehearsals: undo expert verifications (D-078), then restart for fresh caches.
        Invoke-Step "docker compose exec -T backend python -m scripts.unverify"
        Invoke-Step "docker compose restart backend"
    }
    "reset" { Invoke-Step "docker compose down -v" }
    "prod" {
        Invoke-Step "docker compose -f docker-compose.prod.yml up -d --build"
        Write-Host "Production build: http://localhost:8080"
    }
    "prod-down" { Invoke-Step "docker compose -f docker-compose.prod.yml down" }
    default { Write-Host "Usage: ./tasks.ps1 <up|down|logs|seed|test|lint|demo|check|unverify|reset|prod|prod-down>" }
}
