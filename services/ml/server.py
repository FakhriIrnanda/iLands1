from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from typing import List, Optional
import sys
from pathlib import Path
import pandas as pd
sys.path.insert(0, str(Path(__file__).resolve().parent))   # import works from any working directory
import weather_rf

app = FastAPI()

class WeatherRiskIn(BaseModel):
    # hourly series in LOCAL time (Asia/Kuala_Lumpur): ~8 past days + forecast days
    times: List[str]                       # 'YYYY-MM-DDTHH:00'
    rain: List[Optional[float]]            # mm / h
    temp: List[Optional[float]]            # deg C
    rh: List[Optional[float]]              # %
    soil: List[Optional[float]]            # m3/m3 (0-7 cm)
    target_dates: List[str]                # 'YYYY-MM-DD', one risk result per date

@app.post('/weather-risk')
def weather_risk(inp: WeatherRiskIn):
    """EXPERIMENTAL weather risk model (LOW/MEDIUM/HIGH) per day."""
    n = len(inp.times)
    if not (len(inp.rain) == len(inp.temp) == len(inp.rh) == len(inp.soil) == n):
        raise HTTPException(422, 'series must have equal length')
    hourly = pd.DataFrame({'rain': inp.rain, 'temp': inp.temp, 'rh': inp.rh, 'soil': inp.soil},
                          index=pd.to_datetime(inp.times)).astype(float)
    table, rain_day = weather_rf.feature_table(hourly)
    days = []
    for d in inp.target_dates:
        feats = weather_rf.features_for(table, d)
        if feats is None:
            days.append({'date': d, 'ok': False})
            continue
        rd = rain_day.get(pd.Timestamp(d).normalize())
        days.append({'date': d, 'ok': True, **weather_rf.predict_level(feats),
                     'rain_day': None if rd is None or pd.isna(rd) else round(float(rd), 1),
                     'features': {k: round(v, 3) for k, v in feats.items()}})
    return {'days': days, 'model': 'Weather risk model (experimental)'}

@app.get('/health')
def health():
    return {'ok': True}
