from fastapi import FastAPI
from pydantic import BaseModel
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))   # import works from any working directory
import rain_level

app = FastAPI()

class RainLevelSite(BaseModel):
    region: str
    past: dict[str, list]                  # ECMWF 9 km: time, precipitation (32+ past days)
    fc: dict[str, list]                    # ECMWF 25 km: time, forecasts made 1 and 2 days before (1+ day ahead)

class RainLevelIn(BaseModel):
    sites: dict[str, RainLevelSite]        # all sites together: the model uses the regional mean of the forecasts
    now: str                               # local 'YYYY-MM-DDTHH:MM'

@app.post('/rain-level')
def rain_level_days(inp: RainLevelIn):
    """EXPERIMENTAL. The level on the dashboard, every 2 hours: from the chance of extreme rain and how much rain already fell."""
    return rain_level.levels({k: v.model_dump() for k, v in inp.sites.items()}, inp.now)

@app.get('/health')
def health():
    return {'ok': True}
