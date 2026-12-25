"""Runtime configuration, read from environment variables / backend/.env."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict

GROQ_URL = "https://api.groq.com/openai/v1"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    neo4j_uri: str = "bolt://localhost:7687"
    neo4j_user: str = "neo4j"
    neo4j_password: str = "legacylens"
    neo4j_database: str = "neo4j"

    query_timeout_s: float = 10.0
    max_depth: int = 5
    keep_warm_s: float = 120  # read the graph this often so the first click after idle is fast
    max_limit: int = 300

    # Hosted copy (D-081): only the database in these settings; POST /api/connect refuses others.
    hosted: bool = False
    # POST /api/ask calls per minute (D-082): per client address and for everybody. 0 = no limit.
    ask_rate_per_min: int = 0
    ask_rate_global_per_min: int = 0

    # Optional GitHub token for read-only PR diff fetching (never used to post comments).
    github_token: str = ""

    # LLM (optional). Groq by default (D-001, D-049); any OpenAI-compatible endpoint works.
    llm_provider: str = "groq"  # groq | openai_compatible | none
    llm_base_url: str = ""
    llm_model: str = ""
    llm_api_key: str = ""
    llm_timeout_s: float = 25.0

    @property
    def llm_url(self) -> str:
        if self.llm_base_url:
            return self.llm_base_url.rstrip("/")
        return GROQ_URL if self.llm_provider == "groq" else ""

    @property
    def llm_enabled(self) -> bool:
        if self.llm_provider == "none" or not self.llm_url or not self.llm_model:
            return False
        local = "localhost" in self.llm_url or "host.docker.internal" in self.llm_url
        return bool(self.llm_api_key.strip() or local)


@lru_cache
def get_settings() -> Settings:
    return Settings()
